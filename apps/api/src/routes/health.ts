import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { audit, HttpError, type Ctx } from "../app.js";
import { addDays, fromDate, toDate, todayIn } from "../lib/dates.js";
import { toJson } from "../lib/serialize.js";
import { upsertSourced } from "../reminders.js";

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD");
const hhmm = z.string().regex(/^\d{2}:\d{2}$/, "use HH:MM");

/** Each kind has a fixed number of values and a default unit. */
export const METRIC_KINDS = {
  weight: { values: 1, unit: "kg" },
  blood_pressure: { values: 2, unit: "mmHg" }, // systolic, diastolic
  blood_sugar: { values: 1, unit: "mg/dL" },
  heart_rate: { values: 1, unit: "bpm" },
  other: { values: 1, unit: "" },
} as const;
type Kind = keyof typeof METRIC_KINDS;

const MetricInput = z.object({
  kind: z.enum(Object.keys(METRIC_KINDS) as [Kind, ...Kind[]]),
  values: z.array(z.number().positive().max(100_000)).min(1).max(2),
  unit: z.string().trim().max(20).optional(),
  measuredOn: ymd,
  note: z.string().trim().max(1000).nullish(),
}).refine((m) => m.values.length === METRIC_KINDS[m.kind].values, { message: "Wrong number of values for this kind of reading", path: ["values"] });

const ApptInput = z.object({
  title: z.string().trim().min(1).max(200),
  doctor: z.string().trim().max(200).nullish(),
  date: ymd,
  time: hhmm.nullish(),
  notes: z.string().trim().max(4000).nullish(),
  remind: z.boolean().default(true),
});

const MedInput = z.object({
  name: z.string().trim().min(1).max(200),
  dosage: z.string().trim().max(500).nullish(),
  startDate: ymd.nullish(),
  endDate: ymd.nullish(),
  refillDate: ymd.nullish(),
  notes: z.string().trim().max(4000).nullish(),
}).refine((m) => !m.startDate || !m.endDate || m.endDate >= m.startDate, { message: "End date is before the start date", path: ["endDate"] });

type Appt = NonNullable<Awaited<ReturnType<Ctx["prisma"]["healthAppointment"]["findFirst"]>>>;
type Med = NonNullable<Awaited<ReturnType<Ctx["prisma"]["medication"]["findFirst"]>>>;

export async function syncAppointmentReminder(ctx: Ctx, a: Appt) {
  const live = !a.deletedAt && a.status === "SCHEDULED" && a.remind;
  // Reminder titles go to push services, so they carry no doctor or notes.
  return upsertSourced(ctx, "health_appointment", a.id, live ? {
    title: `Appointment: ${a.title}`, category: "health", dueAt: fromDate(a.date)!, rrule: null, offsetsDays: [1, 0], priority: 1,
  } : null);
}

export async function syncMedicationReminder(ctx: Ctx, m: Med) {
  const live = !m.deletedAt && m.refillDate && (!m.endDate || m.endDate >= m.refillDate);
  return upsertSourced(ctx, "medication", m.id, live ? {
    title: `Refill ${m.name}`, category: "health", dueAt: fromDate(m.refillDate)!, rrule: null, offsetsDays: [3, 0], priority: 2,
  } : null);
}

const metricView = (ctx: Ctx, r: { id: string; kind: string; unit: string; measuredOn: Date; bodyEnc: Buffer | Uint8Array }) => {
  const body = JSON.parse(ctx.cipher.decrypt(Buffer.from(r.bodyEnc))!) as { values: number[]; note?: string };
  return { id: r.id, kind: r.kind, unit: r.unit, measuredOn: fromDate(r.measuredOn)!, values: body.values, note: body.note ?? null };
};

const apptView = (ctx: Ctx, a: Appt, today: string) => ({
  id: a.id, title: a.title, doctor: a.doctor, date: fromDate(a.date)!, time: a.time, status: a.status, remind: a.remind,
  notes: ctx.cipher.decrypt(a.notesEnc), overdue: a.status === "SCHEDULED" && fromDate(a.date)! < today,
});

const medView = (ctx: Ctx, m: Med, today: string) => {
  const refill = m.refillDate ? fromDate(m.refillDate)! : null;
  const end = m.endDate ? fromDate(m.endDate)! : null;
  return {
    id: m.id, name: m.name, dosage: ctx.cipher.decrypt(m.dosageEnc), notes: ctx.cipher.decrypt(m.notesEnc),
    startDate: m.startDate ? fromDate(m.startDate) : null, endDate: end, refillDate: refill,
    active: !end || end >= today,
    refillSoon: !!refill && refill <= addDays(today, 7) && (!end || end >= refill),
  };
};

/** Latest reading, the one before it, and the average of the last 30 days. Values are in the unit entered. */
export function trend(points: { measuredOn: string; values: number[] }[], today: string) {
  const sorted = [...points].sort((a, b) => (a.measuredOn < b.measuredOn ? 1 : -1)); // newest first
  const latest = sorted[0] ?? null;
  const previous = sorted[1] ?? null;
  const since = addDays(today, -30);
  const recent = sorted.filter((p) => p.measuredOn >= since);
  const n = latest?.values.length ?? 0;
  const avg30 = recent.length ? Array.from({ length: n }, (_, i) => Math.round((recent.reduce((s, p) => s + (p.values[i] ?? 0), 0) / recent.length) * 10) / 10) : null;
  const change = latest && previous ? latest.values.map((v, i) => Math.round((v - (previous.values[i] ?? v)) * 10) / 10) : null;
  return { latest, previous, change, avg30, count: sorted.length };
}

export async function healthSummary(ctx: Ctx) {
  const today = todayIn(ctx.env.TIMEZONE, ctx.now());
  const [appts, meds] = await Promise.all([
    ctx.prisma.healthAppointment.findMany({ where: { deletedAt: null, status: "SCHEDULED", date: { gte: toDate(today) } }, orderBy: [{ date: "asc" }, { time: "asc" }], take: 5 }),
    ctx.prisma.medication.findMany({ where: { deletedAt: null } }),
  ]);
  const meds2 = meds.map((m) => medView(ctx, m, today));
  return {
    upcomingAppointments: appts.map((a) => ({ id: a.id, title: a.title, date: fromDate(a.date)!, time: a.time })),
    refillsSoon: meds2.filter((m) => m.refillSoon).map((m) => ({ id: m.id, name: m.name, refillDate: m.refillDate })),
  };
}

export async function healthRoutes(app: FastifyInstance, ctx: Ctx) {
  const today = () => todayIn(ctx.env.TIMEZONE, ctx.now());

  // ----- readings -----
  app.get("/health/metrics", async (req) => {
    const q = z.object({ kind: z.enum(Object.keys(METRIC_KINDS) as [Kind, ...Kind[]]).optional() }).parse(req.query);
    const rows = await ctx.prisma.healthMetric.findMany({ where: { deletedAt: null, ...(q.kind ? { kind: q.kind } : {}) }, orderBy: { measuredOn: "desc" }, take: 500 });
    return rows.map((r) => metricView(ctx, r));
  });

  app.post("/health/metrics", async (req, reply) => {
    const b = MetricInput.parse(req.body);
    const r = await ctx.prisma.healthMetric.create({
      data: { kind: b.kind, unit: b.unit || METRIC_KINDS[b.kind].unit, measuredOn: toDate(b.measuredOn), bodyEnc: ctx.cipher.encrypt(JSON.stringify({ values: b.values, note: b.note ?? undefined }))! },
    });
    await audit(ctx, "create", "health_metric", r.id);
    return reply.code(201).send(metricView(ctx, r));
  });

  app.delete("/health/metrics/:id", async (req, reply) => {
    const id = (req.params as { id: string }).id;
    const r = await ctx.prisma.healthMetric.findFirst({ where: { id, deletedAt: null } });
    if (!r) throw new HttpError(404, "Reading not found");
    await ctx.prisma.healthMetric.update({ where: { id }, data: { deletedAt: ctx.now() } });
    await audit(ctx, "delete", "health_metric", id);
    return reply.code(204).send();
  });

  /** Trend per kind of reading. */
  app.get("/health/trends", async () => {
    const rows = await ctx.prisma.healthMetric.findMany({ where: { deletedAt: null }, orderBy: { measuredOn: "desc" }, take: 2000 });
    const by = new Map<string, { measuredOn: string; values: number[]; unit: string }[]>();
    for (const r of rows) {
      const v = metricView(ctx, r);
      by.set(r.kind, [...(by.get(r.kind) ?? []), { measuredOn: v.measuredOn, values: v.values, unit: r.unit }]);
    }
    return [...by.entries()].map(([kind, pts]) => ({ kind, unit: pts[0]!.unit, ...trend(pts, today()) }));
  });

  // ----- appointments -----
  app.get("/health/appointments", async (req) => {
    const q = z.object({ status: z.enum(["upcoming", "past", "all"]).default("upcoming") }).parse(req.query);
    const t = today();
    const rows = await ctx.prisma.healthAppointment.findMany({
      where: { deletedAt: null, ...(q.status === "upcoming" ? { status: "SCHEDULED" } : q.status === "past" ? { status: { not: "SCHEDULED" } } : {}) },
      orderBy: [{ date: q.status === "past" ? "desc" : "asc" }, { time: "asc" }], take: 300,
    });
    return rows.map((a) => apptView(ctx, a, t));
  });

  app.post("/health/appointments", async (req, reply) => {
    const b = ApptInput.parse(req.body);
    const a = await ctx.prisma.healthAppointment.create({
      data: { title: b.title, doctor: b.doctor ?? null, date: toDate(b.date), time: b.time ?? null, remind: b.remind, notesEnc: ctx.cipher.encrypt(b.notes) },
    });
    await syncAppointmentReminder(ctx, a);
    await audit(ctx, "create", "health_appointment", a.id);
    return reply.code(201).send(apptView(ctx, a, today()));
  });

  const findAppt = async (id: string) => {
    const a = await ctx.prisma.healthAppointment.findFirst({ where: { id, deletedAt: null } });
    if (!a) throw new HttpError(404, "Appointment not found");
    return a;
  };

  app.patch("/health/appointments/:id", async (req) => {
    const id = (req.params as { id: string }).id;
    await findAppt(id);
    const b = ApptInput.partial().extend({ status: z.enum(["SCHEDULED", "DONE", "CANCELLED"]).optional() }).parse(req.body);
    const a = await ctx.prisma.healthAppointment.update({
      where: { id },
      data: {
        ...(b.title !== undefined ? { title: b.title } : {}), ...(b.doctor !== undefined ? { doctor: b.doctor } : {}),
        ...(b.date !== undefined ? { date: toDate(b.date) } : {}), ...(b.time !== undefined ? { time: b.time } : {}),
        ...(b.remind !== undefined ? { remind: b.remind } : {}), ...(b.status !== undefined ? { status: b.status } : {}),
        ...(b.notes !== undefined ? { notesEnc: ctx.cipher.encrypt(b.notes) } : {}),
      },
    });
    await syncAppointmentReminder(ctx, a);
    await audit(ctx, "update", "health_appointment", id);
    return apptView(ctx, a, today());
  });

  app.delete("/health/appointments/:id", async (req, reply) => {
    const id = (req.params as { id: string }).id;
    await findAppt(id);
    const a = await ctx.prisma.healthAppointment.update({ where: { id }, data: { deletedAt: ctx.now() } });
    await syncAppointmentReminder(ctx, a);
    await audit(ctx, "delete", "health_appointment", id);
    return reply.code(204).send();
  });

  // ----- medications -----
  app.get("/health/medications", async () => {
    const t = today();
    const rows = await ctx.prisma.medication.findMany({ where: { deletedAt: null }, orderBy: { name: "asc" } });
    return rows.map((m) => medView(ctx, m, t));
  });

  const medData = (b: Partial<z.infer<typeof MedInput>>) => ({
    ...(b.name !== undefined ? { name: b.name } : {}),
    ...(b.dosage !== undefined ? { dosageEnc: ctx.cipher.encrypt(b.dosage) } : {}),
    ...(b.notes !== undefined ? { notesEnc: ctx.cipher.encrypt(b.notes) } : {}),
    ...(b.startDate !== undefined ? { startDate: b.startDate ? toDate(b.startDate) : null } : {}),
    ...(b.endDate !== undefined ? { endDate: b.endDate ? toDate(b.endDate) : null } : {}),
    ...(b.refillDate !== undefined ? { refillDate: b.refillDate ? toDate(b.refillDate) : null } : {}),
  });

  app.post("/health/medications", async (req, reply) => {
    const m = await ctx.prisma.medication.create({ data: { name: "", ...medData(MedInput.parse(req.body)) } });
    await syncMedicationReminder(ctx, m);
    await audit(ctx, "create", "medication", m.id);
    return reply.code(201).send(medView(ctx, m, today()));
  });

  app.patch("/health/medications/:id", async (req) => {
    const id = (req.params as { id: string }).id;
    if (!(await ctx.prisma.medication.findFirst({ where: { id, deletedAt: null } }))) throw new HttpError(404, "Medication not found");
    const m = await ctx.prisma.medication.update({ where: { id }, data: medData(MedInput.innerType().partial().parse(req.body)) });
    await syncMedicationReminder(ctx, m);
    await audit(ctx, "update", "medication", id);
    return medView(ctx, m, today());
  });

  app.delete("/health/medications/:id", async (req, reply) => {
    const id = (req.params as { id: string }).id;
    if (!(await ctx.prisma.medication.findFirst({ where: { id, deletedAt: null } }))) throw new HttpError(404, "Medication not found");
    const m = await ctx.prisma.medication.update({ where: { id }, data: { deletedAt: ctx.now() } });
    await syncMedicationReminder(ctx, m);
    await audit(ctx, "delete", "medication", id);
    return reply.code(204).send();
  });

  app.get("/health/summary", async () => healthSummary(ctx));
}

import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { audit, HttpError, type Ctx } from "../app.js";
import { addDays, fromDate, toDate, todayIn } from "../lib/dates.js";
import { toJson } from "../lib/serialize.js";
import { upsertSourced } from "../reminders.js";

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD");
export const STAGES = ["WISHLIST", "APPLIED", "INTERVIEWING", "OFFER", "ACCEPTED", "REJECTED", "WITHDRAWN"] as const;
const CLOSED = ["ACCEPTED", "REJECTED", "WITHDRAWN"];

const GoalInput = z.object({ title: z.string().trim().min(1).max(200), targetDate: ymd.nullish(), notes: z.string().trim().max(4000).nullish() });
const SkillInput = z.object({
  name: z.string().trim().min(1).max(100), level: z.number().int().min(1).max(5).default(1), targetLevel: z.number().int().min(1).max(5).nullish(), notes: z.string().trim().max(2000).nullish(),
});
const CertInput = z.object({
  name: z.string().trim().min(1).max(200), issuer: z.string().trim().max(200).nullish(), issuedOn: ymd.nullish(), expiresOn: ymd.nullish(), documentId: z.string().uuid().nullish(),
}).refine((c) => !c.issuedOn || !c.expiresOn || c.expiresOn >= c.issuedOn, { message: "Expiry is before the issue date", path: ["expiresOn"] });
const AppInput = z.object({
  company: z.string().trim().min(1).max(200), role: z.string().trim().min(1).max(200), stage: z.enum(STAGES).default("APPLIED"),
  appliedOn: ymd.nullish(), nextStepOn: ymd.nullish(), nextStep: z.string().trim().max(200).nullish(), notes: z.string().trim().max(4000).nullish(),
});

const d = (v: string | null | undefined) => (v === undefined ? undefined : v ? toDate(v) : null);

export async function syncCertReminder(ctx: Ctx, c: { id: string; name: string; expiresOn: Date | null; deletedAt: Date | null }) {
  return upsertSourced(ctx, "certification", c.id, !c.deletedAt && c.expiresOn ? {
    title: `${c.name} expires`, category: "career", dueAt: fromDate(c.expiresOn)!, rrule: null, offsetsDays: [60, 14, 0], priority: 2,
  } : null);
}

export async function syncApplicationReminder(ctx: Ctx, a: { id: string; company: string; stage: string; nextStepOn: Date | null; nextStep: string | null; deletedAt: Date | null }) {
  const live = !a.deletedAt && !CLOSED.includes(a.stage) && a.nextStepOn;
  return upsertSourced(ctx, "job_application", a.id, live ? {
    title: `${a.nextStep || "Next step"}: ${a.company}`, category: "career", dueAt: fromDate(a.nextStepOn)!, rrule: null, offsetsDays: [1, 0], priority: 1,
  } : null);
}

export async function careerSummary(ctx: Ctx) {
  const today = todayIn(ctx.env.TIMEZONE, ctx.now());
  const [apps, certs, goals] = await Promise.all([
    ctx.prisma.jobApplication.findMany({ where: { deletedAt: null, stage: { notIn: CLOSED } }, orderBy: [{ nextStepOn: { sort: "asc", nulls: "last" } }] }),
    ctx.prisma.certification.findMany({ where: { deletedAt: null, expiresOn: { not: null, lte: toDate(addDays(today, 90)) } }, orderBy: { expiresOn: "asc" } }),
    ctx.prisma.careerGoal.count({ where: { deletedAt: null, status: "ACTIVE" } }),
  ]);
  return {
    activeApplications: apps.length,
    nextSteps: apps.filter((a) => a.nextStepOn).slice(0, 3).map((a) => ({ id: a.id, company: a.company, nextStep: a.nextStep, date: fromDate(a.nextStepOn)! })),
    certificationsExpiring: certs.map((c) => ({ id: c.id, name: c.name, expiresOn: fromDate(c.expiresOn)!, expired: fromDate(c.expiresOn)! < today })),
    activeGoals: goals,
  };
}

export async function careerRoutes(app: FastifyInstance, ctx: Ctx) {
  const today = () => todayIn(ctx.env.TIMEZONE, ctx.now());
  const dateOut = (v: Date | null) => (v ? fromDate(v) : null);

  // ----- goals -----
  const goalOut = (g: { id: string; title: string; targetDate: Date | null; status: string; notes: string | null }) => ({ ...g, targetDate: dateOut(g.targetDate) });
  app.get("/career/goals", async () => (await ctx.prisma.careerGoal.findMany({ where: { deletedAt: null }, orderBy: [{ status: "asc" }, { targetDate: { sort: "asc", nulls: "last" } }] })).map(goalOut));
  app.post("/career/goals", async (req, reply) => {
    const b = GoalInput.parse(req.body);
    const g = await ctx.prisma.careerGoal.create({ data: { title: b.title, targetDate: d(b.targetDate) ?? null, notes: b.notes ?? null } });
    await audit(ctx, "create", "career_goal", g.id);
    return reply.code(201).send(goalOut(g));
  });
  app.patch("/career/goals/:id", async (req) => {
    const id = (req.params as { id: string }).id;
    if (!(await ctx.prisma.careerGoal.findFirst({ where: { id, deletedAt: null } }))) throw new HttpError(404, "Goal not found");
    const b = GoalInput.partial().extend({ status: z.enum(["ACTIVE", "ACHIEVED", "DROPPED"]).optional() }).parse(req.body);
    return goalOut(await ctx.prisma.careerGoal.update({ where: { id }, data: { title: b.title, status: b.status, notes: b.notes, targetDate: d(b.targetDate) } }));
  });
  app.delete("/career/goals/:id", async (req, reply) => {
    const id = (req.params as { id: string }).id;
    if (!(await ctx.prisma.careerGoal.findFirst({ where: { id, deletedAt: null } }))) throw new HttpError(404, "Goal not found");
    await ctx.prisma.careerGoal.update({ where: { id }, data: { deletedAt: ctx.now() } });
    return reply.code(204).send();
  });

  // ----- skills -----
  const skillOut = (s: { id: string; name: string; level: number; targetLevel: number | null; notes: string | null }) => ({ ...s, gap: s.targetLevel ? Math.max(0, s.targetLevel - s.level) : 0 });
  app.get("/career/skills", async () => (await ctx.prisma.skill.findMany({ where: { deletedAt: null }, orderBy: { name: "asc" } })).map(skillOut));
  app.post("/career/skills", async (req, reply) => {
    const b = SkillInput.parse(req.body);
    const s = await ctx.prisma.skill.create({ data: { name: b.name, level: b.level, targetLevel: b.targetLevel ?? null, notes: b.notes ?? null } });
    return reply.code(201).send(skillOut(s));
  });
  app.patch("/career/skills/:id", async (req) => {
    const id = (req.params as { id: string }).id;
    if (!(await ctx.prisma.skill.findFirst({ where: { id, deletedAt: null } }))) throw new HttpError(404, "Skill not found");
    const b = SkillInput.partial().parse(req.body);
    return skillOut(await ctx.prisma.skill.update({ where: { id }, data: b }));
  });
  app.delete("/career/skills/:id", async (req, reply) => {
    const id = (req.params as { id: string }).id;
    if (!(await ctx.prisma.skill.findFirst({ where: { id, deletedAt: null } }))) throw new HttpError(404, "Skill not found");
    await ctx.prisma.skill.update({ where: { id }, data: { deletedAt: ctx.now() } });
    return reply.code(204).send();
  });

  // ----- certifications -----
  const certOut = (c: { id: string; name: string; issuer: string | null; issuedOn: Date | null; expiresOn: Date | null; documentId: string | null }) => {
    const exp = dateOut(c.expiresOn);
    const t = today();
    return { ...c, issuedOn: dateOut(c.issuedOn), expiresOn: exp, expired: !!exp && exp < t, expiringSoon: !!exp && exp >= t && exp <= addDays(t, 90) };
  };
  const checkDoc = async (id: string | null | undefined) => {
    if (id && !(await ctx.prisma.document.findFirst({ where: { id, deletedAt: null } }))) throw new HttpError(400, "That document does not exist");
  };
  app.get("/career/certifications", async () => (await ctx.prisma.certification.findMany({ where: { deletedAt: null }, orderBy: [{ expiresOn: { sort: "asc", nulls: "last" } }] })).map(certOut));
  app.post("/career/certifications", async (req, reply) => {
    const b = CertInput.parse(req.body);
    await checkDoc(b.documentId);
    const c = await ctx.prisma.certification.create({ data: { name: b.name, issuer: b.issuer ?? null, issuedOn: d(b.issuedOn) ?? null, expiresOn: d(b.expiresOn) ?? null, documentId: b.documentId ?? null } });
    await syncCertReminder(ctx, c);
    await audit(ctx, "create", "certification", c.id);
    return reply.code(201).send(certOut(c));
  });
  app.patch("/career/certifications/:id", async (req) => {
    const id = (req.params as { id: string }).id;
    if (!(await ctx.prisma.certification.findFirst({ where: { id, deletedAt: null } }))) throw new HttpError(404, "Certification not found");
    const b = CertInput.innerType().partial().parse(req.body);
    await checkDoc(b.documentId);
    const c = await ctx.prisma.certification.update({ where: { id }, data: { name: b.name, issuer: b.issuer, documentId: b.documentId, issuedOn: d(b.issuedOn), expiresOn: d(b.expiresOn) } });
    await syncCertReminder(ctx, c);
    return certOut(c);
  });
  app.delete("/career/certifications/:id", async (req, reply) => {
    const id = (req.params as { id: string }).id;
    if (!(await ctx.prisma.certification.findFirst({ where: { id, deletedAt: null } }))) throw new HttpError(404, "Certification not found");
    const c = await ctx.prisma.certification.update({ where: { id }, data: { deletedAt: ctx.now() } });
    await syncCertReminder(ctx, c);
    return reply.code(204).send();
  });

  // ----- applications -----
  type App = NonNullable<Awaited<ReturnType<typeof ctx.prisma.jobApplication.findFirst>>>;
  const appOut = (a: App) => {
    const next = dateOut(a.nextStepOn);
    return {
      id: a.id, company: a.company, role: a.role, stage: a.stage, appliedOn: dateOut(a.appliedOn), nextStepOn: next, nextStep: a.nextStep,
      notes: ctx.cipher.decrypt(a.notesEnc), open: !CLOSED.includes(a.stage), overdue: !!next && !CLOSED.includes(a.stage) && next < today(),
    };
  };
  app.get("/career/applications", async (req) => {
    const q = z.object({ status: z.enum(["open", "closed", "all"]).default("open") }).parse(req.query);
    const rows = await ctx.prisma.jobApplication.findMany({
      where: { deletedAt: null, ...(q.status === "open" ? { stage: { notIn: CLOSED } } : q.status === "closed" ? { stage: { in: CLOSED } } : {}) },
      orderBy: [{ nextStepOn: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }], take: 300,
    });
    return rows.map(appOut);
  });
  app.post("/career/applications", async (req, reply) => {
    const b = AppInput.parse(req.body);
    const a = await ctx.prisma.jobApplication.create({
      data: { company: b.company, role: b.role, stage: b.stage, appliedOn: d(b.appliedOn) ?? null, nextStepOn: d(b.nextStepOn) ?? null, nextStep: b.nextStep ?? null, notesEnc: ctx.cipher.encrypt(b.notes) },
    });
    await syncApplicationReminder(ctx, a);
    await audit(ctx, "create", "job_application", a.id);
    return reply.code(201).send(appOut(a));
  });
  app.patch("/career/applications/:id", async (req) => {
    const id = (req.params as { id: string }).id;
    if (!(await ctx.prisma.jobApplication.findFirst({ where: { id, deletedAt: null } }))) throw new HttpError(404, "Application not found");
    const b = AppInput.partial().parse(req.body);
    const a = await ctx.prisma.jobApplication.update({
      where: { id },
      data: { company: b.company, role: b.role, stage: b.stage, nextStep: b.nextStep, appliedOn: d(b.appliedOn), nextStepOn: d(b.nextStepOn), ...(b.notes !== undefined ? { notesEnc: ctx.cipher.encrypt(b.notes) } : {}) },
    });
    await syncApplicationReminder(ctx, a);
    await audit(ctx, "update", "job_application", id);
    return appOut(a);
  });
  app.delete("/career/applications/:id", async (req, reply) => {
    const id = (req.params as { id: string }).id;
    if (!(await ctx.prisma.jobApplication.findFirst({ where: { id, deletedAt: null } }))) throw new HttpError(404, "Application not found");
    const a = await ctx.prisma.jobApplication.update({ where: { id }, data: { deletedAt: ctx.now() } });
    await syncApplicationReminder(ctx, a);
    return reply.code(204).send();
  });

  app.get("/career/summary", async () => toJson(await careerSummary(ctx)));
}

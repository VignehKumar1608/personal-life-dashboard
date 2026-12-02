import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { audit, HttpError, type Ctx } from "../app.js";
import { toJson } from "../lib/serialize.js";
import { addDays, toDate, todayIn } from "../lib/dates.js";
import { materialize, parseRule } from "../reminders.js";

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const ReminderInput = z.object({
  title: z.string().min(1),
  category: z.string().default("custom"),
  priority: z.number().int().min(1).max(3).default(2),
  dueAt: ymd,
  rrule: z.string().nullish().refine((v) => { if (!v) return true; try { parseRule(v); return true; } catch { return false; } }, "Unsupported repeat rule"),
  offsetsDays: z.array(z.number().int().min(-30).max(365)).min(1).default([0]),
  fireTime: z.string().regex(/^\d{2}:\d{2}$/).default("09:00"),
  notes: z.string().nullish(),
});

export async function reminderRoutes(app: FastifyInstance, ctx: Ctx) {
  /** Notifications due in the next N days (default 30), soonest first. */
  app.get("/reminders/upcoming", async (req) => {
    const q = z.object({ days: z.coerce.number().int().min(1).max(365).default(30) }).parse(req.query);
    const today = todayIn(ctx.env.TIMEZONE, ctx.now());
    const rows = await ctx.prisma.reminderOccurrence.findMany({
      where: {
        status: { in: ["SCHEDULED", "SENT", "SNOOZED"] },
        dueDate: { lte: toDate(addDays(today, q.days)) },
        reminder: { active: true },
      },
      include: { reminder: true },
      orderBy: [{ dueDate: "asc" }, { fireAt: "asc" }],
    });
    // One row per reminder + due date: the earliest pending notification for it.
    const seen = new Set<string>();
    const out = rows.filter((r) => {
      const k = `${r.reminderId}:${r.dueDate.toISOString()}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    return toJson(out);
  });

  app.get("/reminders", async () => toJson(await ctx.prisma.reminder.findMany({ where: { active: true }, orderBy: { dueAt: "asc" } })));

  app.post("/reminders", async (req, reply) => {
    const b = ReminderInput.parse(req.body);
    const r = await ctx.prisma.reminder.create({ data: { ...b, dueAt: toDate(b.dueAt), rrule: b.rrule ?? null, timezone: ctx.env.TIMEZONE } });
    await materialize(ctx, r);
    await audit(ctx, "create", "reminder", r.id);
    return reply.code(201).send(toJson(r));
  });

  app.patch("/reminders/:id", async (req) => {
    const id = (req.params as { id: string }).id;
    const existing = await ctx.prisma.reminder.findUnique({ where: { id } });
    if (!existing) throw new HttpError(404, "Reminder not found");
    if (existing.sourceType) throw new HttpError(409, "This reminder follows its record. Edit the record instead.");
    const b = ReminderInput.partial().parse(req.body);
    const r = await ctx.prisma.reminder.update({ where: { id }, data: { ...b, dueAt: b.dueAt ? toDate(b.dueAt) : undefined } });
    await materialize(ctx, r);
    return toJson(r);
  });

  app.delete("/reminders/:id", async (req, reply) => {
    const id = (req.params as { id: string }).id;
    const r = await ctx.prisma.reminder.update({ where: { id }, data: { active: false } });
    await materialize(ctx, r);
    return reply.code(204).send();
  });

  /** Acting on one due date settles every pending notification for it. */
  const act = (status: "COMPLETED" | "SKIPPED") => async (req: { params: unknown }) => {
    const occ = await ctx.prisma.reminderOccurrence.findUnique({ where: { id: (req.params as { id: string }).id } });
    if (!occ) throw new HttpError(404, "Not found");
    await ctx.prisma.reminderOccurrence.updateMany({
      where: { reminderId: occ.reminderId, dueDate: occ.dueDate, status: { in: ["SCHEDULED", "SENT", "SNOOZED"] } },
      data: { status, actedAt: ctx.now() },
    });
    return { ok: true };
  };
  app.post("/occurrences/:id/complete", act("COMPLETED"));
  app.post("/occurrences/:id/skip", act("SKIPPED"));

  app.post("/occurrences/:id/snooze", async (req) => {
    const b = z.object({ minutes: z.number().int().min(5).max(60 * 24 * 7) }).parse(req.body);
    const until = new Date(ctx.now().getTime() + b.minutes * 60_000);
    const occ = await ctx.prisma.reminderOccurrence.update({
      where: { id: (req.params as { id: string }).id },
      data: { status: "SNOOZED", snoozeUntil: until, fireAt: until },
    });
    return toJson(occ);
  });

  /** Notification history. */
  app.get("/reminders/history", async () =>
    toJson(await ctx.prisma.reminderOccurrence.findMany({
      where: { status: { not: "SCHEDULED" } }, include: { reminder: true }, orderBy: { fireAt: "desc" }, take: 200,
    })));
}

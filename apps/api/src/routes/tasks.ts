import type { Task } from "@prisma/client";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { audit, HttpError, type Ctx } from "../app.js";
import { addDays, fromDate, toDate, todayIn } from "../lib/dates.js";
import { toJson } from "../lib/serialize.js";
import { upsertSourced } from "../reminders.js";

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD");
const CATEGORIES = ["loan_payment", "card_payment", "insurance_renewal", "construction", "health", "career", "personal", "document_expiry", "custom"] as const;

const TaskInput = z.object({
  title: z.string().trim().min(1).max(200),
  notes: z.string().trim().max(4000).nullish(),
  dueDate: ymd.nullish(),
  priority: z.number().int().min(1).max(3).default(2),
  category: z.enum(CATEGORIES).default("custom"),
  relatedType: z.enum(["debt", "policy", "construction_project", "document"]).nullish(),
  relatedId: z.string().uuid().nullish(),
  remind: z.boolean().default(false),
}).refine((t) => !t.remind || !!t.dueDate, { message: "A reminder needs a due date", path: ["remind"] })
  .refine((t) => !!t.relatedType === !!t.relatedId, { message: "Give both the kind and the id of the related record", path: ["relatedId"] });

export async function syncTaskReminder(ctx: Ctx, t: Task) {
  const live = !t.deletedAt && t.status === "OPEN" && t.remind && t.dueDate;
  return upsertSourced(ctx, "task", t.id, live ? {
    title: t.title, category: t.category, dueAt: fromDate(t.dueDate)!, rrule: null, offsetsDays: [0], priority: t.priority,
  } : null);
}

const data = (b: z.infer<typeof TaskInput>) => ({
  title: b.title, notes: b.notes ?? null, dueDate: b.dueDate ? toDate(b.dueDate) : null, priority: b.priority, category: b.category,
  relatedType: b.relatedType ?? null, relatedId: b.relatedId ?? null, remind: b.remind,
});

export async function taskRoutes(app: FastifyInstance, ctx: Ctx) {
  const find = async (id: string) => {
    const t = await ctx.prisma.task.findFirst({ where: { id, deletedAt: null } });
    if (!t) throw new HttpError(404, "Task not found");
    return t;
  };

  app.get("/tasks", async (req) => {
    const q = z.object({ status: z.enum(["open", "done", "all"]).default("open") }).parse(req.query);
    const rows = await ctx.prisma.task.findMany({
      where: { deletedAt: null, ...(q.status === "all" ? {} : { status: q.status === "open" ? "OPEN" : "DONE" }) },
      // Open: dated first by date, undated last. Done: most recently completed first.
      orderBy: q.status === "done" ? [{ completedAt: "desc" }] : [{ dueDate: { sort: "asc", nulls: "last" } }, { priority: "asc" }, { createdAt: "asc" }],
      take: 500,
    });
    const today = todayIn(ctx.env.TIMEZONE, ctx.now());
    return rows.map((t) => ({ ...(toJson(t) as object), overdue: t.status === "OPEN" && !!t.dueDate && fromDate(t.dueDate)! < today }));
  });

  app.post("/tasks", async (req, reply) => {
    const t = await ctx.prisma.task.create({ data: data(TaskInput.parse(req.body)) });
    await syncTaskReminder(ctx, t);
    await audit(ctx, "create", "task", t.id);
    return reply.code(201).send(toJson(t));
  });

  app.patch("/tasks/:id", async (req) => {
    const old = await find((req.params as { id: string }).id);
    // Merge over the stored task so partial edits still validate as a whole.
    const merged = TaskInput.parse({
      title: old.title, notes: old.notes, dueDate: fromDate(old.dueDate), priority: old.priority, category: old.category,
      relatedType: old.relatedType, relatedId: old.relatedId, remind: old.remind, ...(req.body as object),
    });
    const t = await ctx.prisma.task.update({ where: { id: old.id }, data: data(merged) });
    await syncTaskReminder(ctx, t);
    await audit(ctx, "update", "task", t.id);
    return toJson(t);
  });

  for (const [action, status] of [["complete", "DONE"], ["reopen", "OPEN"]] as const) {
    app.post(`/tasks/:id/${action}`, async (req) => {
      const old = await find((req.params as { id: string }).id);
      const t = await ctx.prisma.task.update({ where: { id: old.id }, data: { status, completedAt: status === "DONE" ? ctx.now() : null } });
      await syncTaskReminder(ctx, t);
      await audit(ctx, action, "task", t.id);
      return toJson(t);
    });
  }

  app.delete("/tasks/:id", async (req, reply) => {
    const old = await find((req.params as { id: string }).id);
    const t = await ctx.prisma.task.update({ where: { id: old.id }, data: { deletedAt: ctx.now() } });
    await syncTaskReminder(ctx, t);
    return reply.code(204).send();
  });

  // ---------- Calendar ----------
  interface Item { kind: "reminder" | "task"; id: string; occurrenceId?: string; title: string; category: string; priority: number; state: "pending" | "done" | "skipped"; overdue: boolean }

  /** Everything dated in one month: reminders (loans, renewals, milestones, documents...) and tasks. */
  app.get("/calendar", async (req) => {
    const { month } = z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/) }).parse(req.query);
    const today = todayIn(ctx.env.TIMEZONE, ctx.now());
    const [y, m] = month.split("-").map(Number) as [number, number];
    const range = { gte: new Date(Date.UTC(y, m - 1, 1)), lt: new Date(Date.UTC(y, m, 1)) };

    const [occ, tasks] = await Promise.all([
      ctx.prisma.reminderOccurrence.findMany({
        where: { dueDate: range, status: { not: "CANCELLED" }, // A task with its own reminder is shown once, as the task. (null sourceType needs its own branch: NOT on NULL is never true.)
        reminder: { active: true, OR: [{ sourceType: null }, { sourceType: { not: "task" } }] } },
        include: { reminder: true }, orderBy: [{ dueDate: "asc" }, { fireAt: "asc" }],
      }),
      ctx.prisma.task.findMany({ where: { deletedAt: null, dueDate: range }, orderBy: [{ priority: "asc" }, { createdAt: "asc" }] }),
    ]);

    const days: Record<string, Item[]> = {};
    const put = (date: string, item: Item) => (days[date] ??= []).push(item);

    // Several notifications can exist for one due date (7 days before, on the day). Show it once, finished if any was acted on.
    const grouped = new Map<string, typeof occ>();
    for (const o of occ) grouped.set(`${o.reminderId}:${fromDate(o.dueDate)}`, [...(grouped.get(`${o.reminderId}:${fromDate(o.dueDate)}`) ?? []), o]);
    for (const list of grouped.values()) {
      const first = list[0]!;
      const date = fromDate(first.dueDate)!;
      const acted = list.find((o) => o.status === "COMPLETED") ?? list.find((o) => o.status === "SKIPPED");
      const state = acted ? (acted.status === "COMPLETED" ? "done" : "skipped") : "pending";
      const target = acted ?? list.find((o) => o.status !== "SNOOZED") ?? first;
      put(date, {
        kind: "reminder", id: first.reminderId, occurrenceId: target.id, title: first.reminder.title, category: first.reminder.category,
        priority: first.reminder.priority, state, overdue: state === "pending" && date < today,
      });
    }
    for (const t of tasks) {
      const date = fromDate(t.dueDate)!;
      const state = t.status === "DONE" ? "done" : "pending";
      put(date, { kind: "task", id: t.id, title: t.title, category: t.category, priority: t.priority, state, overdue: state === "pending" && date < today });
    }
    const overdueTotal = await ctx.prisma.task.count({ where: { deletedAt: null, status: "OPEN", dueDate: { lt: toDate(today) } } });
    return { month, today, days, overdueTasks: overdueTotal, prev: addDays(`${month}-01`, -1).slice(0, 7), next: addDays(`${month}-28`, 5).slice(0, 7) };
  });
}

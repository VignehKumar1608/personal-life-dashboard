import type { Commitment, CommitmentPayment } from "@prisma/client";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { audit, HttpError, type Ctx } from "../app.js";
import { dateInMonth, fromDate, toDate, todayIn } from "../lib/dates.js";
import { toJson } from "../lib/serialize.js";

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD");
const ymo = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "use YYYY-MM");
const paise = z.number().int().nonnegative().max(1e13);

export const COMMITMENT_CATEGORIES = ["eb_bill", "gas", "water", "internet", "mobile", "school_fee", "insurance", "rent", "subscription", "tax", "other"] as const;
export const FREQUENCIES = ["monthly", "quarterly", "half_yearly", "yearly", "once"] as const;
const STEP: Record<(typeof FREQUENCIES)[number], number> = { monthly: 1, quarterly: 3, half_yearly: 6, yearly: 12, once: 0 };

const CommitmentInput = z.object({
  title: z.string().trim().min(1).max(120),
  category: z.enum(COMMITMENT_CATEGORIES).default("other"),
  amount: paise.default(0),
  frequency: z.enum(FREQUENCIES).default("monthly"),
  dueDay: z.number().int().min(1).max(31).default(1),
  anchorMonth: ymo.nullish(),
  active: z.boolean().default(true),
  notes: z.string().trim().max(2000).nullish(),
}).refine((c) => c.frequency === "monthly" || !!c.anchorMonth, { message: "Say which month it first falls due", path: ["anchorMonth"] });

const monthIndex = (ym: string) => { const [y, m] = ym.split("-").map(Number) as [number, number]; return y * 12 + (m - 1); };

/** Does this commitment fall due in the given month? */
export function dueIn(c: Pick<Commitment, "frequency" | "anchorMonth">, month: string): boolean {
  const step = STEP[c.frequency as keyof typeof STEP] ?? 1;
  if (!c.anchorMonth) return step === 1; // monthly with no start month: every month
  const diff = monthIndex(month) - monthIndex(c.anchorMonth);
  if (diff < 0) return false;
  return step === 0 ? diff === 0 : diff % step === 0;
}

export async function commitmentRoutes(app: FastifyInstance, ctx: Ctx) {
  const find = async (id: string) => {
    const c = await ctx.prisma.commitment.findFirst({ where: { id, deletedAt: null } });
    if (!c) throw new HttpError(404, "Commitment not found");
    return c;
  };
  const row = (c: Commitment) => toJson({ ...c, payments: undefined });
  const data = (b: z.infer<typeof CommitmentInput>) => ({ ...b, anchorMonth: b.anchorMonth ?? null, notes: b.notes ?? null });

  /** One month: what is due, what is paid, and the totals. */
  app.get("/commitments", async (req) => {
    const { month } = z.object({ month: ymo.optional() }).parse(req.query);
    const today = todayIn(ctx.env.TIMEZONE, ctx.now());
    const m = month ?? today.slice(0, 7);
    const all = await ctx.prisma.commitment.findMany({ where: { deletedAt: null }, include: { payments: { where: { month: m } } }, orderBy: [{ dueDay: "asc" }, { title: "asc" }] });
    const due = all.filter((c) => c.active && dueIn(c, m));
    const items = due.map((c) => {
      const p: CommitmentPayment | undefined = c.payments[0];
      const dueDate = dateInMonth(m, c.dueDay);
      const status = p ? "paid" : dueDate < today ? "overdue" : "due";
      return { ...(row(c) as { amount: number }), month: m, dueDate, status, paidAmount: p ? Number(p.amount) : null, paidOn: p ? fromDate(p.paidOn) : null };
    });
    const sum = (f: (i: (typeof items)[number]) => number) => items.reduce((s, i) => s + f(i), 0);
    const planned = sum((i) => (i.paidAmount ?? i.amount));
    const paid = sum((i) => i.paidAmount ?? 0);
    return {
      month: m, today, items,
      totals: { planned, paid, remaining: planned - paid, count: items.length, paidCount: items.filter((i) => i.status === "paid").length, overdueCount: items.filter((i) => i.status === "overdue").length },
      // Everything else, so it can be edited or switched on again.
      others: all.filter((c) => !due.includes(c)).map(row),
    };
  });

  app.post("/commitments", async (req, reply) => {
    const c = await ctx.prisma.commitment.create({ data: data(CommitmentInput.parse(req.body)) });
    await audit(ctx, "create", "commitment", c.id);
    return reply.code(201).send(row(c));
  });

  app.patch("/commitments/:id", async (req) => {
    const old = await find((req.params as { id: string }).id);
    const merged = CommitmentInput.parse({
      title: old.title, category: old.category, amount: Number(old.amount), frequency: old.frequency, dueDay: old.dueDay,
      anchorMonth: old.anchorMonth, active: old.active, notes: old.notes, ...(req.body as object),
    });
    const c = await ctx.prisma.commitment.update({ where: { id: old.id }, data: data(merged) });
    await audit(ctx, "update", "commitment", c.id);
    return row(c);
  });

  app.delete("/commitments/:id", async (req, reply) => {
    const old = await find((req.params as { id: string }).id);
    await ctx.prisma.commitment.update({ where: { id: old.id }, data: { deletedAt: ctx.now() } });
    await audit(ctx, "delete", "commitment", old.id);
    return reply.code(204).send();
  });

  /** Mark a month's bill paid. The amount defaults to the expected one; give it when the bill differed. */
  app.post("/commitments/:id/pay", async (req) => {
    const old = await find((req.params as { id: string }).id);
    const b = z.object({ month: ymo, amount: paise.optional(), paidOn: ymd.optional(), note: z.string().trim().max(500).nullish() }).parse(req.body);
    if (!dueIn(old, b.month)) throw new HttpError(400, "This commitment is not due in that month");
    const paidOn = toDate(b.paidOn ?? todayIn(ctx.env.TIMEZONE, ctx.now()));
    const amount = BigInt(b.amount ?? Number(old.amount));
    const p = await ctx.prisma.commitmentPayment.upsert({
      where: { commitmentId_month: { commitmentId: old.id, month: b.month } },
      create: { commitmentId: old.id, month: b.month, amount, paidOn, note: b.note ?? null },
      update: { amount, paidOn, note: b.note ?? null },
    });
    await audit(ctx, "pay", "commitment", old.id);
    return toJson(p);
  });

  /** Undo "paid" for a month. */
  app.delete("/commitments/:id/pay", async (req, reply) => {
    const old = await find((req.params as { id: string }).id);
    const { month } = z.object({ month: ymo }).parse(req.query);
    await ctx.prisma.commitmentPayment.deleteMany({ where: { commitmentId: old.id, month } });
    return reply.code(204).send();
  });
}

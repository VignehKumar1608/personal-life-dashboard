import type { FastifyInstance } from "fastify";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { summarizeCashFlow, type Transaction as EngineTxn } from "@pld/finance-engine";
import { audit, HttpError, type Ctx } from "../app.js";
import { toJson } from "../lib/serialize.js";
import { toDate } from "../lib/dates.js";
import { parseRule } from "../reminders.js";

const paise = z.number().int().nonnegative();
const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const ym = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const TxnKind = z.enum(["INCOME", "EXPENSE", "CARD_SPEND", "CARD_PAYMENT", "TRANSFER", "SAVINGS_CONTRIBUTION"]);

/** Monthly equivalent of a recurring rule (yearly ÷ 12, weekly × 52 ÷ 12). */
export function monthlyEquivalent(amount: number, rrule: string): number {
  const r = parseRule(rrule);
  const perYear = { DAILY: 365, WEEKLY: 52, MONTHLY: 12, YEARLY: 1 }[r.freq] / r.interval;
  return Math.round((amount * perYear) / 12);
}

export async function cashRoutes(app: FastifyInstance, ctx: Ctx) {
  // ---------- Accounts ----------
  app.get("/accounts", async () => toJson(await ctx.prisma.account.findMany({ where: { deletedAt: null }, include: { creditCard: true } })));

  app.post("/accounts", async (req, reply) => {
    const b = z.object({
      name: z.string().min(1),
      kind: z.enum(["bank", "cash", "wallet", "credit_card"]),
      card: z.object({ issuer: z.string().nullish(), creditLimit: paise, statementDay: z.number().int().min(1).max(31), dueDay: z.number().int().min(1).max(31), annualRatePct: z.number().nullish() }).optional(),
    }).parse(req.body);
    if (b.kind === "credit_card" && !b.card) throw new HttpError(400, "Credit card details are required");
    const a = await ctx.prisma.account.create({
      data: {
        name: b.name, kind: b.kind,
        ...(b.card ? { creditCard: { create: { ...b.card, issuer: b.card.issuer ?? null, creditLimit: BigInt(b.card.creditLimit), annualRatePct: b.card.annualRatePct ?? null } } } : {}),
      },
      include: { creditCard: true },
    });
    return reply.code(201).send(toJson(a));
  });

  // ---------- Transactions ----------
  app.post("/transactions", async (req, reply) => {
    const b = z.object({
      accountId: z.string().uuid(), kind: TxnKind, date: ymd, amount: paise.refine((v) => v > 0),
      category: z.string().nullish(), fixed: z.boolean().default(false), description: z.string().nullish(),
      toAccountId: z.string().uuid().nullish(),
      /** Client-generated id so a retried request is not saved twice. */
      clientId: z.string().min(8).optional(),
      externalRef: z.string().optional(),
    }).parse(req.body);
    if ((b.kind === "TRANSFER" || b.kind === "CARD_PAYMENT") && !b.toAccountId) throw new HttpError(400, "Choose the account the money went to");
    const dedupeKey = b.externalRef ? `ref:${b.accountId}:${b.externalRef.trim().toLowerCase()}` : `client:${b.clientId ?? randomUUID()}`;
    const dup = await ctx.prisma.transaction.findUnique({ where: { dedupeKey } });
    if (dup) return reply.code(200).send({ ...(toJson(dup) as object), duplicate: true });
    const { clientId: _c, externalRef: _e, ...data } = b;
    const t = await ctx.prisma.transaction.create({ data: { ...data, date: toDate(b.date), amount: BigInt(b.amount), dedupeKey } });
    return reply.code(201).send(toJson(t));
  });

  app.get("/transactions", async (req) => {
    const q = z.object({ month: ym }).parse(req.query);
    const [y, m] = q.month.split("-").map(Number) as [number, number];
    const rows = await ctx.prisma.transaction.findMany({
      where: { deletedAt: null, date: { gte: new Date(Date.UTC(y, m - 1, 1)), lt: new Date(Date.UTC(y, m, 1)) } },
      orderBy: { date: "desc" },
    });
    return toJson(rows);
  });

  app.delete("/transactions/:id", async (req, reply) => {
    const t = await ctx.prisma.transaction.findUnique({ where: { id: (req.params as { id: string }).id } });
    if (!t || t.deletedAt) throw new HttpError(404, "Not found");
    await ctx.prisma.transaction.update({ where: { id: t.id }, data: { deletedAt: ctx.now(), dedupeKey: `${t.dedupeKey}#void:${t.id}` } });
    await audit(ctx, "delete", "transaction", t.id);
    return reply.code(204).send();
  });

  /**
   * Monthly cash-flow report. Debt payments come from the debt payment records (split into
   * principal and interest), so they are never counted twice with a bank transaction.
   */
  app.get("/cashflow/:month", async (req) => {
    const month = ym.parse((req.params as { month: string }).month);
    const [y, m] = month.split("-").map(Number) as [number, number];
    const range = { gte: new Date(Date.UTC(y, m - 1, 1)), lt: new Date(Date.UTC(y, m, 1)) };
    const [txns, payments] = await Promise.all([
      ctx.prisma.transaction.findMany({ where: { deletedAt: null, date: range } }),
      ctx.prisma.debtPayment.findMany({ where: { deletedAt: null, status: "PAID", paidDate: range } }),
    ]);
    const engine: EngineTxn[] = [];
    for (const t of txns) {
      const amount = Number(t.amount);
      switch (t.kind) {
        case "INCOME": engine.push({ kind: "income", amount }); break;
        case "EXPENSE": engine.push({ kind: "expense", amount, fixed: t.fixed }); break;
        case "CARD_SPEND": engine.push({ kind: "card_spend", amount, fixed: t.fixed }); break;
        case "CARD_PAYMENT": engine.push({ kind: "card_payment", amount }); break;
        case "TRANSFER": engine.push({ kind: "transfer", amount }); break;
        case "SAVINGS_CONTRIBUTION": engine.push({ kind: "savings_contribution", amount }); break;
        case "DEBT_PAYMENT": break; // counted from debt payment records below
      }
    }
    for (const p of payments) {
      const principal = Number(p.principal ?? 0n);
      const charges = Number(p.charges ?? 0n);
      engine.push({ kind: "debt_payment", principal, interest: Number(p.amount) - principal - charges, charges });
    }
    return { month, ...summarizeCashFlow(engine) };
  });

  // ---------- Recurring income and bills ----------
  const RuleInput = z.object({
    name: z.string().min(1), kind: z.enum(["INCOME", "EXPENSE", "SAVINGS_CONTRIBUTION"]), amount: paise,
    category: z.string().nullish(), fixed: z.boolean().default(true),
    rrule: z.string().refine((v) => { try { parseRule(v); return true; } catch { return false; } }, "Unsupported repeat rule"),
    startDate: ymd, endDate: ymd.nullish(),
  });
  app.get("/recurring", async () => {
    const rows = await ctx.prisma.recurringRule.findMany({ where: { active: true }, orderBy: { name: "asc" } });
    return rows.map((r) => ({ ...(toJson(r) as object), monthlyEquivalent: monthlyEquivalent(Number(r.amount), r.rrule) }));
  });
  app.post("/recurring", async (req, reply) => {
    const b = RuleInput.parse(req.body);
    const r = await ctx.prisma.recurringRule.create({
      data: { ...b, amount: BigInt(b.amount), category: b.category ?? null, startDate: toDate(b.startDate), endDate: b.endDate ? toDate(b.endDate) : null },
    });
    return reply.code(201).send(toJson(r));
  });
  app.patch("/recurring/:id", async (req) => {
    const b = RuleInput.partial().parse(req.body);
    const r = await ctx.prisma.recurringRule.update({
      where: { id: (req.params as { id: string }).id },
      data: { ...b, amount: b.amount === undefined ? undefined : BigInt(b.amount), startDate: b.startDate ? toDate(b.startDate) : undefined, endDate: b.endDate === undefined ? undefined : b.endDate ? toDate(b.endDate) : null },
    });
    return toJson(r);
  });
  app.delete("/recurring/:id", async (req, reply) => {
    await ctx.prisma.recurringRule.update({ where: { id: (req.params as { id: string }).id }, data: { active: false } });
    return reply.code(204).send();
  });

  // ---------- Planned one-off items (premium due, PF credit, a confirmed bonus) ----------
  app.get("/planned", async () => toJson(await ctx.prisma.plannedCashItem.findMany({ orderBy: { month: "asc" } })));
  app.post("/planned", async (req, reply) => {
    const b = z.object({
      month: ym, name: z.string().min(1), amount: z.number().int(), confirmed: z.boolean().default(false),
      debtId: z.string().uuid().nullish(), fromCash: z.boolean().default(true),
    }).parse(req.body);
    const p = await ctx.prisma.plannedCashItem.create({ data: { ...b, month: toDate(`${b.month}-01`), amount: BigInt(b.amount), debtId: b.debtId ?? null } });
    return reply.code(201).send(toJson(p));
  });
  app.delete("/planned/:id", async (req, reply) => {
    await ctx.prisma.plannedCashItem.delete({ where: { id: (req.params as { id: string }).id } });
    return reply.code(204).send();
  });
}

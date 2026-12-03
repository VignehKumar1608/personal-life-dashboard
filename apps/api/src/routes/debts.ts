import type { FastifyInstance } from "fastify";
import { Prisma, type Debt, type DebtPayment } from "@prisma/client";
import { z } from "zod";
import { addMonths, buildSchedule, monthlyInterest, NegativeAmortizationError, paymentDedupeKey } from "@pld/finance-engine";
import { audit, HttpError, type Ctx } from "../app.js";
import { big, toJson } from "../lib/serialize.js";
import { toDate, todayIn } from "../lib/dates.js";
import { syncDebtReminders } from "../reminders.js";

const paise = z.number().int().nonnegative();
const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const DebtInput = z.object({
  name: z.string().min(1),
  category: z.enum(["HOME_LOAN", "LAND_LOAN", "PERSONAL_LOAN", "PRIVATE_FINANCE", "GOLD_LOAN", "VEHICLE_LOAN", "CREDIT_CARD", "FAMILY_BORROWING", "INTEREST_ONLY", "OTHER"]),
  customCategory: z.string().nullish(),
  lender: z.string().nullish(),
  originalPrincipal: paise.nullish(),
  outstandingPrincipal: paise,
  annualRatePct: z.number().min(0).max(100).nullish(),
  rateType: z.enum(["FIXED", "FLOATING"]).default("FIXED"),
  tenureMonths: z.number().int().positive().nullish(),
  startDate: ymd.nullish(),
  maturityDate: ymd.nullish(),
  emiAmount: paise.nullish(),
  emiDueDay: z.number().int().min(1).max(31).nullish(),
  interestOnlyAmount: paise.nullish(),
  repaymentKind: z.enum(["emi", "instalment", "interest_only", "bullet", "staged"]).default("emi"),
  othersPayMonthly: paise.nullish(),
  accruedInterest: paise.nullish(),
  interestDueDates: z.array(ymd).default([]),
  sanctionedAmount: paise.nullish(),
  emiStartDate: ymd.nullish(),
  prepaymentChargePct: z.number().min(0).max(100).nullish(),
  prepaymentTerms: z.string().nullish(),
  noPrepaymentUntil: ymd.nullish(),
  collateral: z.string().nullish(),
  accountNumber: z.string().nullish(),
  notes: z.string().nullish(),
  /** Staged loans: cumulative share released by month. Replaces the stored plan when given. */
  disbursements: z.array(z.object({ month: z.string().regex(/^\d{4}-\d{2}$/), cumulativePct: z.number().min(0).max(100), confirmed: z.boolean().default(false) })).optional(),
});

async function saveDisbursements(ctx: Ctx, debtId: string, list: z.infer<typeof DebtInput>["disbursements"]) {
  if (!list) return;
  await ctx.prisma.$transaction([
    ctx.prisma.debtDisbursement.deleteMany({ where: { debtId } }),
    ctx.prisma.debtDisbursement.createMany({ data: list.map((x) => ({ debtId, month: toDate(`${x.month}-01`), cumulativePct: x.cumulativePct, confirmed: x.confirmed })) }),
  ]);
}

function debtData(ctx: Ctx, d: Partial<z.infer<typeof DebtInput>>) {
  const date = (v: string | null | undefined) => (v === undefined ? undefined : v === null ? null : toDate(v));
  const { accountNumber, interestDueDates, disbursements: _d, ...rest } = d;
  return {
    ...rest,
    originalPrincipal: big(d.originalPrincipal),
    outstandingPrincipal: big(d.outstandingPrincipal) as bigint | undefined,
    emiAmount: big(d.emiAmount),
    interestOnlyAmount: big(d.interestOnlyAmount),
    othersPayMonthly: big(d.othersPayMonthly),
    accruedInterest: big(d.accruedInterest),
    sanctionedAmount: big(d.sanctionedAmount),
    startDate: date(d.startDate),
    maturityDate: date(d.maturityDate),
    emiStartDate: date(d.emiStartDate),
    noPrepaymentUntil: date(d.noPrepaymentUntil),
    interestDueDates: interestDueDates?.map(toDate),
    ...(accountNumber !== undefined ? { accountNumberEnc: ctx.cipher.encrypt(accountNumber) } : {}),
  };
}

/** Creates a debt with its staged-loan plan, audit entry and reminder. Shared by the route and the import script. */
export async function createDebt(ctx: Ctx, body: z.infer<typeof DebtInput>) {
  const d = await ctx.prisma.debt.create({ data: debtData(ctx, body) as Prisma.DebtCreateInput });
  await saveDisbursements(ctx, d.id, body.disbursements);
  await audit(ctx, "create", "debt", d.id);
  await syncDebtReminders(ctx, d);
  return d;
}

export function debtOut(ctx: Ctx, d: Debt) {
  const acct = ctx.cipher.decrypt(d.accountNumberEnc);
  return { ...(toJson(d) as object), hasAccountNumber: !!acct, accountNumberMasked: acct ? "••••" + acct.slice(-4) : null };
}

const PaymentInput = z.object({
  kind: z.enum(["EMI", "INTEREST_ONLY", "PREPAYMENT", "MANUAL"]),
  dueDate: ymd.nullish(),
  paidDate: ymd.nullish(),
  amount: paise.refine((v) => v > 0, "must be more than 0"),
  principal: paise.nullish(),
  interest: paise.nullish(),
  charges: paise.nullish(),
  status: z.enum(["PENDING", "PAID", "OVERDUE"]).default("PAID"),
  externalRef: z.string().nullish(),
});
type PaymentIn = z.infer<typeof PaymentInput>;

/**
 * Splits a payment into principal / interest when the user didn't. Interest is only estimated
 * for regular payments on a debt with a known rate; prepayments go fully to principal (less charges).
 */
function split(debt: Debt, p: PaymentIn): { principal: number; interest: number; charges: number } {
  const charges = p.charges ?? 0;
  if (p.principal != null || p.interest != null) {
    const principal = p.principal ?? p.amount - (p.interest ?? 0) - charges;
    const interest = p.interest ?? p.amount - principal - charges;
    if (principal < 0 || interest < 0 || principal + interest + charges !== p.amount) {
      throw new HttpError(400, "Principal, interest and charges must add up to the amount");
    }
    return { principal, interest, charges };
  }
  if (p.kind === "PREPAYMENT") return { principal: p.amount - charges, interest: 0, charges };
  if (p.kind === "INTEREST_ONLY") return { principal: 0, interest: p.amount - charges, charges };
  // An instalment debt with no rate (family or interest-free) has nothing to split: the whole payment repays it.
  if (debt.annualRatePct === null && debt.repaymentKind === "instalment") return { principal: p.amount - charges, interest: 0, charges };
  if (debt.annualRatePct === null) return { principal: 0, interest: 0, charges: 0 }; // unknown: record amount only
  const interest = Math.min(p.amount - charges, monthlyInterest(Number(debt.outstandingPrincipal), debt.annualRatePct.toNumber()));
  return { principal: p.amount - charges - interest, interest, charges };
}

/** Principal effect of a payment on the outstanding balance (only paid payments count). */
const principalEffect = (p: Pick<DebtPayment, "status" | "principal" | "deletedAt">) =>
  p.status === "PAID" && !p.deletedAt ? Number(p.principal ?? 0n) : 0;

async function getDebt(ctx: Ctx, id: string) {
  const d = await ctx.prisma.debt.findFirst({ where: { id, deletedAt: null } });
  if (!d) throw new HttpError(404, "Debt not found");
  return d;
}

export async function debtRoutes(app: FastifyInstance, ctx: Ctx) {
  app.get("/debts", async (req) => {
    const q = z.object({ includeClosed: z.coerce.boolean().default(false) }).parse(req.query);
    const debts = await ctx.prisma.debt.findMany({
      where: { deletedAt: null, ...(q.includeClosed ? {} : { closedAt: null }) },
      orderBy: [{ annualRatePct: { sort: "desc", nulls: "last" } }, { name: "asc" }],
    });
    return debts.map((d) => debtOut(ctx, d));
  });

  app.get("/debts/:id", async (req) => {
    const d = await getDebt(ctx, (req.params as { id: string }).id);
    const disbursements = await ctx.prisma.debtDisbursement.findMany({ where: { debtId: d.id }, orderBy: { month: "asc" } });
    return { ...debtOut(ctx, d), disbursements: toJson(disbursements) };
  });

  /** Reveals the full loan account number. Audited. */
  app.get("/debts/:id/account-number", async (req) => {
    const d = await getDebt(ctx, (req.params as { id: string }).id);
    await audit(ctx, "reveal", "debt.accountNumber", d.id);
    return { accountNumber: ctx.cipher.decrypt(d.accountNumberEnc) };
  });

  app.post("/debts", async (req, reply) => {
    const d = await createDebt(ctx, DebtInput.parse(req.body));
    return reply.code(201).send(debtOut(ctx, d));
  });

  app.patch("/debts/:id", async (req) => {
    const existing = await getDebt(ctx, (req.params as { id: string }).id);
    const body = DebtInput.partial().parse(req.body);
    const data = debtData(ctx, body) as Prisma.DebtUpdateInput;
    const rateChanged = body.annualRatePct != null && existing.annualRatePct?.toNumber() !== body.annualRatePct;
    const d = await ctx.prisma.$transaction(async (tx) => {
      if (rateChanged) {
        await tx.debtRateChange.create({
          data: { debtId: existing.id, effectiveFrom: toDate(todayIn(ctx.env.TIMEZONE, ctx.now())), annualRatePct: body.annualRatePct! },
        });
      }
      return tx.debt.update({ where: { id: existing.id }, data });
    });
    await saveDisbursements(ctx, d.id, body.disbursements);
    await audit(ctx, "update", "debt", d.id, { fields: Object.keys(body) });
    await syncDebtReminders(ctx, d);
    return debtOut(ctx, d);
  });

  app.post("/debts/:id/close", async (req) => {
    const d = await getDebt(ctx, (req.params as { id: string }).id);
    const closed = await ctx.prisma.debt.update({ where: { id: d.id }, data: { closedAt: ctx.now() } });
    await audit(ctx, "close", "debt", d.id);
    await syncDebtReminders(ctx, closed);
    return debtOut(ctx, closed);
  });

  app.delete("/debts/:id", async (req, reply) => {
    const d = await getDebt(ctx, (req.params as { id: string }).id);
    const deleted = await ctx.prisma.debt.update({ where: { id: d.id }, data: { deletedAt: ctx.now() } });
    await audit(ctx, "delete", "debt", d.id);
    await syncDebtReminders(ctx, deleted);
    return reply.code(204).send();
  });

  /** Repayment schedule from today's outstanding balance. */
  app.get("/debts/:id/schedule", async (req) => {
    const d = await getDebt(ctx, (req.params as { id: string }).id);
    if (d.annualRatePct === null) throw new HttpError(422, "Add the interest rate to see a schedule");
    const today = todayIn(ctx.env.TIMEZONE, ctx.now());
    const thisMonth = today.slice(0, 7);
    // If this month's regular payment is already recorded, the balance already reflects it: start next month.
    const paidThisMonth = await ctx.prisma.debtPayment.count({
      where: {
        debtId: d.id, deletedAt: null, status: "PAID", kind: { in: ["EMI", "INTEREST_ONLY"] },
        paidDate: { gte: toDate(`${thisMonth}-01`), lt: toDate(`${addMonths(thisMonth, 1)}-01`) },
      },
    });
    const firstPaymentMonth = paidThisMonth > 0 ? addMonths(thisMonth, 1) : thisMonth;
    try {
      const s = buildSchedule({
        principal: Number(d.outstandingPrincipal),
        annualRatePct: d.annualRatePct.toNumber(),
        firstPaymentMonth,
        ...(d.repaymentKind === "interest_only" ? { interestOnly: true } : d.emiAmount ? { emi: Number(d.emiAmount) } : d.tenureMonths ? { tenureMonths: d.tenureMonths } : {}),
      });
      return { ...s, floatingRateNote: d.rateType === "FLOATING" ? "Floating rate: this schedule assumes today's rate stays the same." : null };
    } catch (e) {
      if (e instanceof NegativeAmortizationError) throw new HttpError(422, "The EMI does not cover the monthly interest, so this loan never closes.");
      if (e instanceof RangeError) throw new HttpError(422, "Add the EMI or tenure to see a schedule");
      throw e;
    }
  });

  // ---------- Payments ----------

  app.get("/debts/:id/payments", async (req) => {
    const d = await getDebt(ctx, (req.params as { id: string }).id);
    const rows = await ctx.prisma.debtPayment.findMany({ where: { debtId: d.id, deletedAt: null }, orderBy: [{ paidDate: "desc" }, { dueDate: "desc" }] });
    return toJson(rows);
  });

  app.post("/debts/:id/payments", async (req, reply) => {
    const debt = await getDebt(ctx, (req.params as { id: string }).id);
    const body = PaymentInput.parse(req.body);
    const payment = await recordPayment(ctx, debt, body);
    return reply.code(201).send(toJson(payment));
  });

  /** Correct a payment: the old row is voided and a new one supersedes it, so history is kept. */
  app.post("/payments/:id/correct", async (req) => {
    const old = await ctx.prisma.debtPayment.findFirst({ where: { id: (req.params as { id: string }).id, deletedAt: null } });
    if (!old) throw new HttpError(404, "Payment not found");
    const debt = await getDebt(ctx, old.debtId);
    const body = PaymentInput.parse(req.body);
    const created = await ctx.prisma.$transaction(async (tx) => {
      await voidPayment(tx, old);
      const fresh = await tx.debt.findUniqueOrThrow({ where: { id: debt.id } });
      return insertPayment(tx, fresh, body, old.id);
    });
    await audit(ctx, "correct", "debtPayment", created.id, { supersedes: old.id });
    return toJson(created);
  });

  app.delete("/payments/:id", async (req, reply) => {
    const old = await ctx.prisma.debtPayment.findFirst({ where: { id: (req.params as { id: string }).id, deletedAt: null } });
    if (!old) throw new HttpError(404, "Payment not found");
    await ctx.prisma.$transaction((tx) => voidPayment(tx, old));
    await audit(ctx, "delete", "debtPayment", old.id);
    return reply.code(204).send();
  });

  app.post("/payments/:id/mark-paid", async (req) => {
    const p = await ctx.prisma.debtPayment.findFirst({ where: { id: (req.params as { id: string }).id, deletedAt: null } });
    if (!p) throw new HttpError(404, "Payment not found");
    if (p.status === "PAID") return toJson(p);
    const body = z.object({ paidDate: ymd }).parse(req.body);
    const updated = await ctx.prisma.$transaction(async (tx) => {
      const u = await tx.debtPayment.update({ where: { id: p.id }, data: { status: "PAID", paidDate: toDate(body.paidDate) } });
      await applyPrincipal(tx, p.debtId, principalEffect(u));
      return u;
    });
    await audit(ctx, "markPaid", "debtPayment", p.id);
    return toJson(updated);
  });
}

type Tx = Prisma.TransactionClient;

async function applyPrincipal(tx: Tx, debtId: string, delta: number) {
  if (delta === 0) return;
  const d = await tx.debt.findUniqueOrThrow({ where: { id: debtId } });
  const next = Number(d.outstandingPrincipal) - delta;
  await tx.debt.update({
    where: { id: debtId },
    data: { outstandingPrincipal: BigInt(Math.max(0, next)), closedAt: next <= 0 ? (d.closedAt ?? new Date()) : null },
  });
}

async function insertPayment(tx: Tx, debt: Debt, body: PaymentIn, supersedesId?: string) {
  const date = body.paidDate ?? body.dueDate;
  if (!date) throw new HttpError(400, "Give a paid date or a due date");
  const parts = split(debt, body);
  const dedupeKey = paymentDedupeKey({ debtId: debt.id, date, amount: body.amount, status: "paid", externalRef: body.externalRef ?? undefined });
  const dup = await tx.debtPayment.findUnique({ where: { dedupeKey } });
  if (dup) throw new HttpError(409, "This payment is already recorded", { existing: toJson(dup) });
  const p = await tx.debtPayment.create({
    data: {
      debtId: debt.id, kind: body.kind, amount: BigInt(body.amount),
      principal: BigInt(parts.principal), interest: BigInt(parts.interest), charges: BigInt(parts.charges),
      dueDate: body.dueDate ? toDate(body.dueDate) : null, paidDate: body.paidDate ? toDate(body.paidDate) : null,
      status: body.status, externalRef: body.externalRef ?? null, dedupeKey, supersedesId: supersedesId ?? null,
    },
  });
  await applyPrincipal(tx, debt.id, principalEffect(p));
  return p;
}

async function voidPayment(tx: Tx, p: DebtPayment) {
  await applyPrincipal(tx, p.debtId, -principalEffect(p));
  // Free the dedupe key so a corrected payment with the same date and amount can be recorded.
  await tx.debtPayment.update({ where: { id: p.id }, data: { deletedAt: new Date(), dedupeKey: `${p.dedupeKey}#void:${p.id}` } });
}

export async function recordPayment(ctx: Ctx, debt: Debt, body: PaymentIn) {
  const p = await ctx.prisma.$transaction((tx) => insertPayment(tx, debt, body));
  await audit(ctx, "create", "debtPayment", p.id, { debtId: debt.id });
  return p;
}


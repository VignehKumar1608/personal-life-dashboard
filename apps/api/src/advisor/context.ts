import { type PayoffDebt } from "@pld/finance-engine";
import type { Ctx } from "../app.js";
import { fromDate, todayIn } from "../lib/dates.js";
import { monthlyEquivalent } from "../routes/cash.js";

export interface AdvisorDebt extends PayoffDebt {
  category: string;
  rateType: string;
  /** Rupees per month that someone else pays toward this debt (included in minPayment). */
  othersPayMonthly: number;
}

export interface AdvisorData {
  today: string;
  month: string;
  debts: AdvisorDebt[];
  /** Debts left out of simulations, with the reason. */
  excluded: { name: string; reason: string }[];
  monthly: { income: number; fixedExpenses: number; savings: number; ownDebtPayments: number; surplus: number };
  cash: { opening: number | null; minReserve: number | null };
}

/**
 * Reads the owner's debts and cash lines into the shape the engine and the advisor use.
 * Only figures the engine needs: no account numbers, lender names, notes or documents leave the database.
 */
export async function loadAdvisorData(ctx: Ctx): Promise<AdvisorData> {
  const today = todayIn(ctx.env.TIMEZONE, ctx.now());
  const month = today.slice(0, 7);
  const [owner, debts, rules] = await Promise.all([
    ctx.prisma.owner.findFirstOrThrow(),
    ctx.prisma.debt.findMany({ where: { deletedAt: null, closedAt: null }, orderBy: { createdAt: "asc" } }),
    ctx.prisma.recurringRule.findMany({ where: { active: true } }),
  ]);
  const settings = (owner.settings ?? {}) as { openingCash?: number; minReserve?: number };

  const out: AdvisorDebt[] = [];
  const excluded: AdvisorData["excluded"] = [];
  let ownDebtPayments = 0;
  for (const d of debts) {
    const due = Number(d.emiAmount ?? d.interestOnlyAmount ?? 0n);
    const others = Number(d.othersPayMonthly ?? 0n);
    ownDebtPayments += Math.max(0, due - others);
    if (d.annualRatePct === null) { excluded.push({ name: d.name, reason: "interest rate is missing" }); continue; }
    if (!due) { excluded.push({ name: d.name, reason: "monthly payment is missing" }); continue; }
    const locked = d.noPrepaymentUntil ? fromDate(d.noPrepaymentUntil)! > today : false;
    out.push({
      id: d.id, name: d.name, category: d.category, rateType: d.rateType,
      balance: Number(d.outstandingPrincipal), annualRatePct: d.annualRatePct.toNumber(), minPayment: due,
      prepaymentChargePct: d.prepaymentChargePct?.toNumber(), noPrepayment: locked || undefined, othersPayMonthly: others,
    });
  }

  const active = rules.filter((r) => fromDate(r.startDate)! <= `${month}-31` && (!r.endDate || fromDate(r.endDate)! >= `${month}-01`));
  const sum = (kind: string) => active.filter((r) => r.kind === kind).reduce((s, r) => s + monthlyEquivalent(Number(r.amount), r.rrule), 0);
  const income = sum("INCOME");
  const fixedExpenses = sum("EXPENSE");
  const savings = sum("SAVINGS_CONTRIBUTION");
  return {
    today, month, debts: out, excluded,
    monthly: { income, fixedExpenses, savings, ownDebtPayments, surplus: income - fixedExpenses - savings - ownDebtPayments },
    cash: { opening: settings.openingCash ?? null, minReserve: settings.minReserve ?? null },
  };
}

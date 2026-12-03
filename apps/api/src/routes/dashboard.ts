import type { FastifyInstance } from "fastify";
import type { Debt, DebtDisbursement } from "@prisma/client";
import { addMonths, projectCashFlow, simulatePayoff, type CashLine, type PayoffDebt, type ProjectionDebt } from "@pld/finance-engine";
import type { Ctx } from "../app.js";
import { addDays, fromDate, toDate, todayIn } from "../lib/dates.js";
import { monthlyEquivalent } from "./cash.js";
import { savingsSummary } from "./savings.js";
import { healthSummary } from "./health.js";
import { careerSummary } from "./career.js";
import { computeOverview } from "./construction.js";

export const HIGH_INTEREST_PCT = 18;
const PROJECTION_MONTHS = 24;

/** Required monthly payment from the owner's own cash. */
export function ownMonthlyPayment(d: Debt): number {
  const due = Number(d.emiAmount ?? d.interestOnlyAmount ?? 0n);
  return Math.max(0, due - Number(d.othersPayMonthly ?? 0n));
}

const ym = (d: Date | null) => (d ? fromDate(d)!.slice(0, 7) : undefined);

/** Map a stored debt to the engine's projection model. Returns null when too little is known. */
export function toProjectionDebt(
  d: Debt & { disbursements: DebtDisbursement[] },
  startMonth: string,
  settlements: ProjectionDebt["settlements"],
): ProjectionDebt | null {
  const rate = d.annualRatePct?.toNumber();
  const rates = rate === undefined ? [] : [{ from: startMonth, annualRatePct: rate }];
  const base = { id: d.id, name: d.name, othersPayMonthly: Number(d.othersPayMonthly ?? 0n), settlements };
  const balance = Number(d.outstandingPrincipal);
  switch (d.repaymentKind) {
    case "staged":
      if (rate === undefined || !d.sanctionedAmount || !d.emiStartDate || !d.tenureMonths) return null;
      return {
        ...base, kind: "staged", sanctioned: Number(d.sanctionedAmount), rates, emiStartMonth: ym(d.emiStartDate)!,
        tenureMonths: d.tenureMonths, emi: d.emiAmount ? Number(d.emiAmount) : undefined,
        disbursements: d.disbursements.map((x) => ({ month: ym(x.month)!, cumulativePct: x.cumulativePct.toNumber() })),
      };
    case "bullet":
      if (rate === undefined) return null;
      return {
        ...base, kind: "bullet", balance, rates, accruedInterest: Number(d.accruedInterest ?? 0n),
        interestDueMonths: d.interestDueDates.map((x) => ym(x)!), maturityMonth: ym(d.maturityDate),
      };
    case "interest_only":
      if (rate !== undefined) return { ...base, kind: "interest_only", balance, rates };
      return d.interestOnlyAmount ? { ...base, kind: "instalment", instalment: Number(d.interestOnlyAmount) } : null;
    case "instalment":
      return d.emiAmount ? { ...base, kind: "instalment", instalment: Number(d.emiAmount), endMonth: ym(d.maturityDate), balance: balance || undefined } : null;
    default:
      if (!d.emiAmount) return null;
      if (rate === undefined) return { ...base, kind: "instalment", instalment: Number(d.emiAmount), endMonth: ym(d.maturityDate) };
      return { ...base, kind: "emi", balance, rates, emi: Number(d.emiAmount) };
  }
}

export async function dashboardRoutes(app: FastifyInstance, ctx: Ctx) {
  app.get("/dashboard/summary", async (req) => dashboardSummary(ctx, req.ownerId!));
}

export async function dashboardSummary(ctx: Ctx, ownerId: string) {
  const today = todayIn(ctx.env.TIMEZONE, ctx.now());
  const month = today.slice(0, 7);
  const owner = await ctx.prisma.owner.findUniqueOrThrow({ where: { id: ownerId } });
  const settings = (owner.settings ?? {}) as { openingCash?: number; minReserve?: number };

  const [debts, rules, planned, policies, occurrences, pendingPayments] = await Promise.all([
    ctx.prisma.debt.findMany({ where: { deletedAt: null, closedAt: null }, include: { disbursements: { orderBy: { month: "asc" } } } }),
    ctx.prisma.recurringRule.findMany({ where: { active: true } }),
    ctx.prisma.plannedCashItem.findMany({ where: { month: { gte: toDate(`${month}-01`) } } }),
    ctx.prisma.insurancePolicy.findMany({ where: { deletedAt: null, renewalDate: { gte: toDate(today), lte: toDate(addDays(today, 90)) } }, orderBy: { renewalDate: "asc" } }),
    ctx.prisma.reminderOccurrence.findMany({
      where: { status: { in: ["SCHEDULED", "SENT", "SNOOZED"] }, dueDate: { gte: toDate(today), lte: toDate(addDays(today, 30)) }, reminder: { active: true } },
      include: { reminder: true }, orderBy: { dueDate: "asc" },
    }),
    ctx.prisma.debtPayment.findMany({ where: { deletedAt: null, status: { in: ["PENDING", "OVERDUE"] } }, include: { debt: true }, orderBy: { dueDate: "asc" } }),
  ]);

  // ---- Debt figures ----
  const totalDebt = debts.reduce((s, d) => s + Number(d.outstandingPrincipal), 0);
  const monthlyDebtPayments = debts.reduce((s, d) => s + ownMonthlyPayment(d), 0);
  const byCategory: Record<string, number> = {};
  for (const d of debts) byCategory[d.category] = (byCategory[d.category] ?? 0) + Number(d.outstandingPrincipal);
  const highInterest = debts
    .filter((d) => (d.annualRatePct?.toNumber() ?? 0) >= HIGH_INTEREST_PCT)
    .map((d) => ({ id: d.id, name: d.name, annualRatePct: d.annualRatePct!.toNumber(), outstanding: Number(d.outstandingPrincipal) }));
  // A missing rate always matters; a missing monthly payment only for debts that are paid monthly.
  const paidMonthly = (d: Debt) => d.repaymentKind === "emi" || d.repaymentKind === "interest_only" || d.repaymentKind === "instalment";
  const missingData = debts
    .filter((d) => (d.annualRatePct === null && d.repaymentKind !== "instalment") || (paidMonthly(d) && !d.emiAmount && !d.interestOnlyAmount))
    .map((d) => ({ id: d.id, name: d.name, missing: d.annualRatePct === null ? "rate" : "payment" }));

  // ---- Income and fixed costs (monthly equivalents of recurring rules active this month) ----
  const activeNow = rules.filter((r) => fromDate(r.startDate)! <= `${month}-31` && (!r.endDate || fromDate(r.endDate)! >= `${month}-01`));
  const sumKind = (kind: string) => activeNow.filter((r) => r.kind === kind).reduce((s, r) => s + monthlyEquivalent(Number(r.amount), r.rrule), 0);
  const monthlyIncome = sumKind("INCOME");
  const monthlyFixedExpenses = sumKind("EXPENSE");
  const monthlySavings = sumKind("SAVINGS_CONTRIBUTION");

  // ---- Debt-free estimate on current payments (no extra, no rollover) ----
  const payoffDebts: PayoffDebt[] = debts
    // A rate-free instalment debt (family or interest-free) is still repaid by its instalments, so it counts at 0%.
    .filter((d) => (d.annualRatePct !== null || d.repaymentKind === "instalment") && (d.emiAmount || d.interestOnlyAmount))
    .map((d) => ({ id: d.id, name: d.name, balance: Number(d.outstandingPrincipal), annualRatePct: d.annualRatePct?.toNumber() ?? 0, minPayment: Number(d.emiAmount ?? d.interestOnlyAmount) }));
  const payoff = payoffDebts.length ? simulatePayoff(payoffDebts, { strategy: "avalanche", startMonth: month, rollover: false, maxMonths: 480 }) : null;

  // ---- 24-month cash projection (only confirmed one-offs count) ----
  const line = (r: (typeof rules)[number]): CashLine => ({ name: r.name, amount: monthlyEquivalent(Number(r.amount), r.rrule), from: ym(r.startDate), to: ym(r.endDate) });
  const confirmed = planned.filter((p) => p.confirmed);
  const projDebts = debts
    .map((d) => toProjectionDebt(d, month, confirmed.filter((p) => p.debtId === d.id).map((p) => ({ month: ym(p.month)!, amount: Math.abs(Number(p.amount)), fromCash: p.fromCash }))))
    .filter((d): d is ProjectionDebt => d !== null);
  const projection = projectCashFlow({
    startMonth: month,
    months: PROJECTION_MONTHS,
    openingCash: settings.openingCash ?? 0,
    minReserve: settings.minReserve,
    incomes: rules.filter((r) => r.kind === "INCOME").map(line),
    expenses: rules.filter((r) => r.kind !== "INCOME").map(line),
    oneOffs: confirmed.filter((p) => !p.debtId).map((p) => ({ month: ym(p.month)!, name: p.name, amount: Number(p.amount) })),
    debts: projDebts,
  });

  // ---- Home construction (first active project) ----
  const proj = await ctx.prisma.constructionProject.findFirst({ where: { deletedAt: null }, orderBy: { createdAt: "asc" } });
  const construction = proj ? await (async () => {
    const o = await computeOverview(ctx, proj);
    return {
      id: proj.id, name: proj.name, totals: o.rollup.totals, estimate: o.estimate,
      currentStage: o.current ? { name: o.current.name, completionPct: o.current.completionPct } : null,
      plannedCompletion: o.schedule.plannedCompletion, projectedCompletion: o.schedule.projectedCompletion, delayDays: o.schedule.delayDays,
      alerts: o.alerts.filter((a) => a.severity !== "info").slice(0, 4),
      alertCount: o.alerts.length,
      nextPayments: o.milestones.filter((m) => m.status !== "PAID").slice(0, 3).map((m) => ({ id: m.id, name: m.name, amount: Number(m.amount), dueDate: fromDate(m.dueDate) })),
    };
  })() : null;

  const savings = await savingsSummary(ctx);
  const health = await healthSummary(ctx);
  const career = await careerSummary(ctx);

  // ---- Tasks ----
  const openTasks = await ctx.prisma.task.findMany({
    where: { deletedAt: null, status: "OPEN" }, orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }, { priority: "asc" }], take: 100,
  });
  const tasks = {
    open: openTasks.length,
    overdue: openTasks.filter((t) => t.dueDate && fromDate(t.dueDate)! < today).length,
    next: openTasks.slice(0, 5).map((t) => ({ id: t.id, title: t.title, dueDate: fromDate(t.dueDate), priority: t.priority, overdue: !!t.dueDate && fromDate(t.dueDate)! < today })),
  };

  // ---- Upcoming ----
  const seen = new Set<string>();
  const upcoming = occurrences.filter((o) => {
    const k = `${o.reminderId}:${o.dueDate.toISOString()}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  }).map((o) => ({ occurrenceId: o.id, title: o.reminder.title, category: o.reminder.category, dueDate: fromDate(o.dueDate), priority: o.reminder.priority }));

  return {
    asOf: today,
    finance: {
      totalDebt,
      byCategory,
      monthlyDebtPayments,
      monthlyIncome,
      monthlyFixedExpenses,
      monthlySavings,
      estimatedMonthlySurplus: monthlyIncome - monthlyFixedExpenses - monthlySavings - monthlyDebtPayments,
      highInterest,
      missingData,
      debtFreeMonth: payoff?.debtFreeMonth ?? null,
      debtFreeNote: !payoff ? "Add rates and payments to estimate a debt-free date."
        : payoff.debtFreeMonth ? (missingData.length ? "Excludes debts with missing rate or payment." : null)
        : "Current payments do not clear every debt (interest-only or bullet loans need a plan).",
    },
    projection: {
      firstDeficitMonth: projection.firstDeficitMonth,
      firstNegativeCashMonth: projection.firstNegativeCashMonth,
      lowestCash: projection.lowestCash,
      unconfirmedItemsExcluded: planned.filter((p) => !p.confirmed).length,
      months: projection.months.map((m) => ({ month: m.month, income: m.income, commitments: m.commitments, surplus: m.surplus, oneOffs: m.oneOffs, oneOffNames: m.oneOffNames, cashEnd: m.cashEnd, flags: m.flags })),
      endMonth: addMonths(month, PROJECTION_MONTHS - 1),
    },
    construction,
    tasks,
    health,
    career,
    savings: { totalValue: savings.totalValue, gain: savings.gain, staleCount: savings.staleCount, goals: savings.goals.slice(0, 4) },
    upcoming,
    pendingPayments: pendingPayments.map((p) => ({
      id: p.id, debtId: p.debtId, debtName: p.debt.name, amount: Number(p.amount), dueDate: fromDate(p.dueDate),
      status: p.status === "PENDING" && p.dueDate && fromDate(p.dueDate)! < today ? "OVERDUE" : p.status,
    })),
    renewals: policies.map((p) => ({ id: p.id, name: p.name, category: p.category, renewalDate: fromDate(p.renewalDate), premiumAmount: p.premiumAmount ? Number(p.premiumAmount) : null })),
  };
}

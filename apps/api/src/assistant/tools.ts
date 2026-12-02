import { z } from "zod";
import type { Ctx } from "../app.js";
import { loadAdvisorData } from "../advisor/context.js";
import { addDays, fromDate, toDate, todayIn } from "../lib/dates.js";
import { careerSummary } from "../routes/career.js";
import { computeOverview } from "../routes/construction.js";
import { savingsSummary } from "../routes/savings.js";

/**
 * Read-only lookups for the assistant. Each returns rupees and only fields that are safe to share:
 * no account or policy numbers, lender names, nominees, notes, documents, health records or knowledge notes.
 * The assistant cannot change anything.
 */
const r = (paise: number | bigint | null | undefined) => (paise === null || paise === undefined ? null : Math.round(Number(paise)) / 100);
const HEALTH_SOURCES = ["health_appointment", "medication"];

export const TOOL_NAMES = ["get_overview", "list_upcoming_reminders", "list_open_tasks", "get_savings", "get_construction", "list_insurance", "get_career"] as const;

export const TOOL_DEFS = [
  { name: "get_overview", description: "Today's date, monthly income, fixed expenses, savings, debt payments and surplus, the emergency reserve, and every open debt (balance, interest rate, monthly payment, category). Amounts in rupees.", input_schema: { type: "object", properties: {}, additionalProperties: false } },
  { name: "list_upcoming_reminders", description: "Reminders and payments falling due in the next N days (default 30, max 365): loan and card payments, insurance renewals, construction payments, tasks, career dates.", input_schema: { type: "object", properties: { days: { type: "integer", minimum: 1, maximum: 365 } } } },
  { name: "list_open_tasks", description: "Open tasks with due date, priority and whether overdue.", input_schema: { type: "object", properties: {}, additionalProperties: false } },
  { name: "get_savings", description: "Savings goals (progress, target) and the total value of investments with gain or loss and how many values are out of date.", input_schema: { type: "object", properties: {}, additionalProperties: false } },
  { name: "get_construction", description: "The home construction project: budget, money committed and paid, estimated final cost, funding gap, and unpaid payment milestones.", input_schema: { type: "object", properties: {}, additionalProperties: false } },
  { name: "list_insurance", description: "Insurance policies: name, provider, category, cover, premium, renewal date.", input_schema: { type: "object", properties: {}, additionalProperties: false } },
  { name: "get_career", description: "Open job applications with next steps and certifications expiring within 90 days.", input_schema: { type: "object", properties: {}, additionalProperties: false } },
] as const;

export async function runAssistantTool(ctx: Ctx, name: string, input: unknown): Promise<unknown> {
  const today = todayIn(ctx.env.TIMEZONE, ctx.now());
  switch (name) {
    case "get_overview": {
      const d = await loadAdvisorData(ctx);
      return {
        today, monthlyIncome: r(d.monthly.income), monthlyFixedExpenses: r(d.monthly.fixedExpenses), monthlySavings: r(d.monthly.savings),
        monthlyOwnDebtPayments: r(d.monthly.ownDebtPayments), monthlySurplus: r(d.monthly.surplus),
        openingCash: r(d.cash.opening), emergencyReserveTarget: r(d.cash.minReserve),
        debts: d.debts.map((x) => ({ name: x.name, category: x.category, balance: r(x.balance), annualRatePct: x.annualRatePct, monthlyPayment: r(x.minPayment), rateType: x.rateType })),
        debtsMissingRateOrPayment: d.excluded,
      };
    }
    case "list_upcoming_reminders": {
      const { days } = z.object({ days: z.number().int().min(1).max(365).default(30) }).parse(input ?? {});
      const rows = await ctx.prisma.reminderOccurrence.findMany({
        where: { status: { in: ["SCHEDULED", "SENT", "SNOOZED"] }, dueDate: { lte: toDate(addDays(today, days)) }, reminder: { active: true, category: { not: "health" }, NOT: { sourceType: { in: HEALTH_SOURCES } } } },
        include: { reminder: true }, orderBy: [{ dueDate: "asc" }, { fireAt: "asc" }],
      });
      const seen = new Set<string>();
      return rows.filter((o) => { const k = `${o.reminderId}:${o.dueDate.toISOString()}`; if (seen.has(k)) return false; seen.add(k); return true; })
        .map((o) => ({ title: o.reminder.title, dueDate: fromDate(o.dueDate), category: o.reminder.category }));
    }
    case "list_open_tasks": {
      const rows = await ctx.prisma.task.findMany({ where: { deletedAt: null, status: "OPEN", category: { not: "health" } }, orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }], take: 100 });
      return rows.map((t) => ({ title: t.title, dueDate: fromDate(t.dueDate), priority: t.priority, overdue: !!t.dueDate && fromDate(t.dueDate)! < today }));
    }
    case "get_savings": {
      const s = await savingsSummary(ctx);
      return {
        totalInvestmentValue: r(s.totalValue), totalInvested: r(s.totalInvested), gain: r(s.gain), gainPct: s.gainPct, valuesOutOfDate: s.staleCount, plannedMonthlySaving: r(s.plannedMonthlyContributions),
        goals: s.goals.map((g) => ({ name: g.name, progressPct: g.progressPct, saved: r(g.current), target: r(g.target), status: g.status })),
      };
    }
    case "get_construction": {
      const p = await ctx.prisma.constructionProject.findFirst({ where: { deletedAt: null }, orderBy: { createdAt: "asc" } });
      if (!p) return { project: null };
      const o = await computeOverview(ctx, p);
      const t = o.rollup.totals;
      return {
        project: p.name, totalBudget: r(t.budget), committed: r(t.committed), paid: r(t.paid), remainingBudget: r(t.remaining), overrun: r(t.overrun),
        estimatedFinalCost: r(o.estimate.estimatedFinalCost), remainingFundsRequired: r(o.estimate.remainingFundsRequired), fundsAvailable: r(o.estimate.fundsAvailable), fundingGap: r(o.estimate.fundingGap),
        unpaidMilestones: o.milestones.filter((m) => m.status !== "PAID").slice(0, 10).map((m) => ({ name: m.name, amount: r(m.amount), dueDate: fromDate(m.dueDate) })),
      };
    }
    case "list_insurance": {
      const rows = await ctx.prisma.insurancePolicy.findMany({ where: { deletedAt: null }, orderBy: { name: "asc" } });
      return rows.map((p) => ({ name: p.name, provider: p.provider, category: p.category, cover: r(p.coverAmount), premium: r(p.premiumAmount), premiumFrequency: p.premiumFrequency, renewalDate: fromDate(p.renewalDate ?? p.expiryDate) }));
    }
    case "get_career": {
      const c = await careerSummary(ctx);
      return { openApplications: c.activeApplications, nextSteps: c.nextSteps, certificationsExpiring: c.certificationsExpiring };
    }
    default:
      throw new Error(`Unknown tool ${name}`);
  }
}

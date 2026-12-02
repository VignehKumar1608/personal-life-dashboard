import { type Paise, formatINR, assertPaise } from "./money.js";

/**
 * Home construction maths: budget roll-ups, final cost estimate, contractor balances,
 * schedule projection with stage dependencies, and alerts. Pure functions, all money in paise,
 * all dates "YYYY-MM-DD".
 *
 * An expense is either COMMITTED (agreed or billed, not paid yet; its date is the due date)
 * or PAID (its date is the payment date). Used = committed + paid.
 */
export type Day = string;

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const ms = (d: Day) => {
  if (!DAY_RE.test(d)) throw new RangeError(`Invalid date "${d}", expected YYYY-MM-DD`);
  return Date.parse(`${d}T00:00:00Z`);
};
export const addDaysYmd = (d: Day, n: number): Day => new Date(ms(d) + n * 86_400_000).toISOString().slice(0, 10);
export const daysBetween = (from: Day, to: Day): number => Math.round((ms(to) - ms(from)) / 86_400_000);
const maxDay = (a: Day, b: Day) => (a >= b ? a : b);

// ---------- Budget ----------

export interface BudgetCategoryInput { id: string; name: string; approved: Paise; revised?: Paise | null }
export type ExpenseStatus = "COMMITTED" | "PAID";
export interface ExpenseInput {
  id: string; categoryId: string; amount: Paise; status: ExpenseStatus; date: Day;
  contractorId?: string | null; stageId?: string | null; invoiceNumber?: string | null;
}

export interface CategoryRollup {
  id: string; name: string; approved: Paise;
  /** Revised budget if there is one, otherwise approved. */
  budget: Paise;
  committed: Paise; paid: Paise; used: Paise; remaining: Paise;
  /** How far used exceeds budget (0 when within budget). */
  overrun: Paise;
  /** used / budget, or null when the budget is 0. */
  pctUsed: number | null;
}

export interface BudgetRollup {
  categories: CategoryRollup[];
  /** Expenses whose category is not in the list. Should be empty; shown so nothing is silently dropped. */
  uncategorised: { committed: Paise; paid: Paise };
  totals: { approved: Paise; budget: Paise; committed: Paise; paid: Paise; used: Paise; remaining: Paise; overrun: Paise };
}

export function budgetRollup(categories: readonly BudgetCategoryInput[], expenses: readonly ExpenseInput[]): BudgetRollup {
  const byId = new Map<string, CategoryRollup>();
  for (const c of categories) {
    assertPaise(c.approved, `${c.name} approved`);
    const budget = c.revised ?? c.approved;
    byId.set(c.id, { id: c.id, name: c.name, approved: c.approved, budget, committed: 0, paid: 0, used: 0, remaining: budget, overrun: 0, pctUsed: null });
  }
  const unc = { committed: 0, paid: 0 };
  for (const e of expenses) {
    assertPaise(e.amount, "expense amount");
    const row = byId.get(e.categoryId);
    const bucket = row ?? unc;
    if (e.status === "PAID") bucket.paid += e.amount;
    else bucket.committed += e.amount;
  }
  const rows = [...byId.values()].map((r) => {
    const used = r.committed + r.paid;
    return { ...r, used, remaining: r.budget - used, overrun: Math.max(0, used - r.budget), pctUsed: r.budget > 0 ? used / r.budget : null };
  });
  const sum = (f: (r: CategoryRollup) => number) => rows.reduce((s, r) => s + f(r), 0);
  const committed = sum((r) => r.committed) + unc.committed;
  const paid = sum((r) => r.paid) + unc.paid;
  const budget = sum((r) => r.budget);
  return {
    categories: rows,
    uncategorised: unc,
    totals: {
      approved: sum((r) => r.approved), budget, committed, paid, used: committed + paid,
      remaining: budget - committed - paid, overrun: sum((r) => r.overrun),
    },
  };
}

export interface CostEstimate {
  /** Sum over categories of the larger of budget and money used: budgets not yet spent are assumed to be spent, overruns stay. */
  estimatedFinalCost: Paise;
  /** What still has to be paid out of pocket to finish: estimate minus already paid. */
  remainingFundsRequired: Paise;
  fundsAvailable: Paise | null;
  /** How much more money is needed beyond the funds secured; 0 when covered; null when funds are unknown. */
  fundingGap: Paise | null;
}

export function estimateFinalCost(rollup: BudgetRollup, fundsAvailable?: Paise | null): CostEstimate {
  const estimatedFinalCost = rollup.categories.reduce((s, c) => s + Math.max(c.budget, c.used), 0)
    + rollup.uncategorised.committed + rollup.uncategorised.paid;
  const funds = fundsAvailable ?? null;
  return {
    estimatedFinalCost,
    remainingFundsRequired: estimatedFinalCost - rollup.totals.paid,
    fundsAvailable: funds,
    fundingGap: funds === null ? null : Math.max(0, estimatedFinalCost - funds),
  };
}

// ---------- Contractors ----------

export interface ContractorInput { id: string; name: string; contractAmount?: Paise | null; warrantyUntil?: Day | null }

export interface ContractorSummary {
  id: string; name: string; contractAmount: Paise | null;
  paid: Paise; committedUnpaid: Paise;
  /** Contract amount minus paid, or the committed unpaid bills when there is no contract amount. */
  pending: Paise;
  overpaid: boolean;
}

export function contractorSummaries(contractors: readonly ContractorInput[], expenses: readonly ExpenseInput[]): ContractorSummary[] {
  return contractors.map((c) => {
    const mine = expenses.filter((e) => e.contractorId === c.id);
    const paid = mine.filter((e) => e.status === "PAID").reduce((s, e) => s + e.amount, 0);
    const committedUnpaid = mine.filter((e) => e.status === "COMMITTED").reduce((s, e) => s + e.amount, 0);
    const contract = c.contractAmount ?? null;
    return {
      id: c.id, name: c.name, contractAmount: contract, paid, committedUnpaid,
      pending: contract !== null ? Math.max(0, contract - paid) : committedUnpaid,
      overpaid: contract !== null && paid > contract,
    };
  });
}

// ---------- Schedule ----------

export type StageStatus = "NOT_STARTED" | "IN_PROGRESS" | "DONE" | "BLOCKED";
export interface StageInput {
  id: string; name: string; status: StageStatus;
  /** 0..100 */
  completionPct: number;
  plannedStart?: Day | null; plannedEnd?: Day | null; actualStart?: Day | null; actualEnd?: Day | null;
  dependsOn: readonly string[];
}

/** Returns the stage ids around a dependency cycle, or null if there is none. */
export function findDependencyCycle(stages: readonly Pick<StageInput, "id" | "dependsOn">[]): string[] | null {
  const deps = new Map(stages.map((s) => [s.id, s.dependsOn]));
  const state = new Map<string, 1 | 2>();
  const stack: string[] = [];
  const visit = (id: string): string[] | null => {
    if (state.get(id) === 2) return null;
    if (state.get(id) === 1) return [...stack.slice(stack.indexOf(id)), id];
    state.set(id, 1);
    stack.push(id);
    for (const d of deps.get(id) ?? []) {
      if (!deps.has(d)) continue;
      const c = visit(d);
      if (c) return c;
    }
    stack.pop();
    state.set(id, 2);
    return null;
  };
  for (const s of stages) {
    const c = visit(s.id);
    if (c) return c;
  }
  return null;
}

export interface StageProjection {
  id: string; name: string; status: StageStatus; completionPct: number;
  plannedStart: Day | null; plannedEnd: Day | null;
  projectedStart: Day | null; projectedEnd: Day | null;
  /** Days later than planned (negative = ahead). null when there is no planned end. */
  delayDays: number | null;
  delayed: boolean;
  /** Dependencies that are not finished yet. */
  waitingOn: string[];
}

export interface ScheduleProjection {
  stages: StageProjection[];
  plannedCompletion: Day | null;
  projectedCompletion: Day | null;
  delayDays: number | null;
}

/**
 * Projects each stage forward from today:
 * - Finished stages use their actual dates.
 * - A stage in progress needs (1 - completion) of its planned length from today.
 * - A stage not started begins on its planned start, or today if that has passed, but never before its dependencies end.
 */
export function projectSchedule(stages: readonly StageInput[], today: Day): ScheduleProjection {
  const cycle = findDependencyCycle(stages);
  if (cycle) throw new RangeError(`Stage dependencies form a loop: ${cycle.join(" → ")}`);
  const byId = new Map(stages.map((s) => [s.id, s]));
  const done = new Map<string, StageProjection>();

  const project = (s: StageInput): StageProjection => {
    const cached = done.get(s.id);
    if (cached) return cached;
    const depProj = s.dependsOn.filter((d) => byId.has(d)).map((d) => project(byId.get(d)!));
    const depsEnd = depProj.reduce<Day | null>((m, d) => (d.projectedEnd ? (m ? maxDay(m, d.projectedEnd) : d.projectedEnd) : m), null);
    const waitingOn = depProj.filter((d) => d.status !== "DONE").map((d) => d.id);
    const duration = s.plannedStart && s.plannedEnd ? Math.max(1, daysBetween(s.plannedStart, s.plannedEnd)) : null;

    let projectedStart: Day | null = null;
    let projectedEnd: Day | null = null;
    if (s.status === "DONE") {
      projectedStart = s.actualStart ?? s.plannedStart ?? null;
      projectedEnd = s.actualEnd ?? s.plannedEnd ?? today;
    } else if (s.status === "IN_PROGRESS") {
      projectedStart = s.actualStart ?? s.plannedStart ?? today;
      if (duration !== null) {
        const remaining = Math.ceil(duration * (1 - Math.min(100, Math.max(0, s.completionPct)) / 100));
        projectedEnd = addDaysYmd(depsEnd && waitingOn.length ? maxDay(today, depsEnd) : today, remaining);
      }
    } else {
      let start = s.plannedStart ? maxDay(s.plannedStart, today) : today;
      if (depsEnd) start = maxDay(start, depsEnd);
      projectedStart = start;
      if (duration !== null) projectedEnd = addDaysYmd(start, duration);
    }
    const plannedEnd = s.plannedEnd ?? null;
    const delayDays = plannedEnd && projectedEnd ? daysBetween(plannedEnd, projectedEnd) : null;
    const out: StageProjection = {
      id: s.id, name: s.name, status: s.status, completionPct: s.status === "DONE" ? 100 : s.completionPct,
      plannedStart: s.plannedStart ?? null, plannedEnd, projectedStart, projectedEnd,
      delayDays, delayed: s.status !== "DONE" && delayDays !== null && delayDays > 0, waitingOn,
    };
    done.set(s.id, out);
    return out;
  };

  const rows = stages.map(project);
  const maxOf = (days: (Day | null)[]) => days.reduce<Day | null>((m, d) => (d ? (m ? maxDay(m, d) : d) : m), null);
  const plannedCompletion = maxOf(rows.map((r) => r.plannedEnd));
  const projectedCompletion = maxOf(rows.map((r) => r.projectedEnd));
  return {
    stages: rows, plannedCompletion, projectedCompletion,
    delayDays: plannedCompletion && projectedCompletion ? daysBetween(plannedCompletion, projectedCompletion) : null,
  };
}

/** The stage being worked on now: first in progress, else the next one that can start; null when all are done. */
export function currentStage(projection: ScheduleProjection): StageProjection | null {
  const open = projection.stages.filter((s) => s.status !== "DONE");
  return open.find((s) => s.status === "IN_PROGRESS") ?? open.find((s) => s.waitingOn.length === 0) ?? open[0] ?? null;
}

// ---------- Monthly report ----------

export function monthlyExpenses(expenses: readonly ExpenseInput[]): { month: string; paid: Paise; committed: Paise }[] {
  const m = new Map<string, { paid: Paise; committed: Paise }>();
  for (const e of expenses) {
    const key = e.date.slice(0, 7);
    const row = m.get(key) ?? { paid: 0, committed: 0 };
    if (e.status === "PAID") row.paid += e.amount;
    else row.committed += e.amount;
    m.set(key, row);
  }
  return [...m.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([month, v]) => ({ month, ...v }));
}

// ---------- Alerts ----------

export interface MilestoneInput {
  id: string; name: string; amount: Paise; dueDate: Day; status: "PENDING" | "PAID" | "OVERDUE"; contractorId?: string | null;
}

export type AlertKind =
  | "category_overrun" | "budget_overrun" | "funding_gap" | "stage_delayed" | "milestone_overdue" | "milestone_due"
  | "contractor_pending" | "missing_invoice" | "warranty_expiring";

export interface ConstructionAlert {
  kind: AlertKind;
  severity: "high" | "medium" | "info";
  message: string;
  ref?: { type: "category" | "stage" | "milestone" | "contractor" | "expense"; id: string };
  date?: Day;
}

export interface AlertInput {
  today: Day;
  rollup: BudgetRollup;
  estimate: CostEstimate;
  schedule: ScheduleProjection;
  milestones: readonly MilestoneInput[];
  contractors: readonly ContractorInput[];
  expenses: readonly ExpenseInput[];
  /** Days ahead for milestone and warranty notices. */
  milestoneDays?: number;
  warrantyDays?: number;
}

const SEVERITY_ORDER = { high: 0, medium: 1, info: 2 } as const;

export function buildAlerts(i: AlertInput): ConstructionAlert[] {
  const out: ConstructionAlert[] = [];
  const milestoneDays = i.milestoneDays ?? 14;
  const warrantyDays = i.warrantyDays ?? 60;

  for (const c of i.rollup.categories) {
    if (c.overrun > 0) {
      out.push({
        kind: "category_overrun", severity: "high", ref: { type: "category", id: c.id },
        message: c.budget === 0 ? `${c.name} has ${formatINR(c.used)} of spending but no budget.` : `${c.name} is ${formatINR(c.overrun)} over its budget of ${formatINR(c.budget)}.`,
      });
    }
  }
  if (i.rollup.totals.overrun > 0 && i.rollup.totals.remaining < 0) {
    out.push({ kind: "budget_overrun", severity: "high", message: `Total spending and commitments are ${formatINR(-i.rollup.totals.remaining)} over the overall budget.` });
  }
  if (i.estimate.fundingGap !== null && i.estimate.fundingGap > 0) {
    out.push({ kind: "funding_gap", severity: "high", message: `Estimated final cost is ${formatINR(i.estimate.estimatedFinalCost)} but only ${formatINR(i.estimate.fundsAvailable ?? 0)} is secured: ${formatINR(i.estimate.fundingGap)} short.` });
  }
  for (const s of i.schedule.stages) {
    if (s.delayed) {
      out.push({
        kind: "stage_delayed", severity: (s.delayDays ?? 0) > 30 ? "high" : "medium", ref: { type: "stage", id: s.id },
        message: `${s.name} is running ${s.delayDays} day${s.delayDays === 1 ? "" : "s"} behind plan.`, date: s.projectedEnd ?? undefined,
      });
    }
  }
  const nameOf = new Map(i.contractors.map((c) => [c.id, c.name]));
  for (const m of i.milestones) {
    if (m.status === "PAID") continue;
    const who = m.contractorId ? ` to ${nameOf.get(m.contractorId) ?? "contractor"}` : "";
    if (m.dueDate < i.today) {
      out.push({ kind: "milestone_overdue", severity: "high", ref: { type: "milestone", id: m.id }, date: m.dueDate, message: `${m.name}: ${formatINR(m.amount)}${who} was due ${m.dueDate}.` });
    } else if (daysBetween(i.today, m.dueDate) <= milestoneDays) {
      out.push({ kind: "milestone_due", severity: "medium", ref: { type: "milestone", id: m.id }, date: m.dueDate, message: `${m.name}: ${formatINR(m.amount)}${who} is due ${m.dueDate}.` });
    }
  }
  // Billed but unpaid and past due, grouped by contractor.
  const overdueBills = new Map<string, { total: Paise; name: string }>();
  for (const e of i.expenses) {
    if (e.status !== "COMMITTED" || e.date >= i.today || !e.contractorId) continue;
    const row = overdueBills.get(e.contractorId) ?? { total: 0, name: nameOf.get(e.contractorId) ?? "Contractor" };
    row.total += e.amount;
    overdueBills.set(e.contractorId, row);
  }
  for (const [id, v] of overdueBills) {
    out.push({ kind: "contractor_pending", severity: "medium", ref: { type: "contractor", id }, message: `${formatINR(v.total)} is billed and unpaid to ${v.name}.` });
  }
  const noInvoice = i.expenses.filter((e) => e.status === "PAID" && !e.invoiceNumber?.trim());
  if (noInvoice.length) {
    const total = noInvoice.reduce((s, e) => s + e.amount, 0);
    out.push({ kind: "missing_invoice", severity: "medium", message: `${noInvoice.length} payment${noInvoice.length === 1 ? "" : "s"} (${formatINR(total)}) ${noInvoice.length === 1 ? "has" : "have"} no invoice number.` });
  }
  for (const c of i.contractors) {
    if (c.warrantyUntil && c.warrantyUntil >= i.today && daysBetween(i.today, c.warrantyUntil) <= warrantyDays) {
      out.push({ kind: "warranty_expiring", severity: "info", ref: { type: "contractor", id: c.id }, date: c.warrantyUntil, message: `${c.name}'s warranty ends ${c.warrantyUntil}. Check the work now.` });
    }
  }
  return out.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
}

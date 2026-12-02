import { type Paise, assertPaise, roundPaise } from "./money.js";
import { type YearMonth, addMonths } from "./month.js";

export interface SavingsMonth {
  month: YearMonth;
  contribution: Paise;
  interest: Paise;
  /** Balance at the end of the month. */
  balance: Paise;
}

export interface SavingsInput {
  /** What is saved today. */
  opening: Paise;
  monthlyContribution: Paise;
  /** Expected yearly return, e.g. 7 for 7%. 0 or omitted means none is assumed. */
  annualRatePct?: number;
  /** First month to project (usually the current month). */
  startMonth: YearMonth;
  months: number;
}

const monthlyRate = (annualRatePct = 0) => annualRatePct / 1200;

/**
 * Month by month growth. Each month earns interest on the balance at its start, then the contribution
 * is added at month end. Interest is rounded to whole paise every month so the series is exact.
 */
export function projectSavings(input: SavingsInput): SavingsMonth[] {
  assertPaise(input.opening, "opening");
  assertPaise(input.monthlyContribution, "monthlyContribution");
  const i = monthlyRate(input.annualRatePct);
  const out: SavingsMonth[] = [];
  let balance = input.opening;
  for (let k = 0; k < input.months; k++) {
    const interest = roundPaise(balance * i);
    balance += interest + input.monthlyContribution;
    out.push({ month: addMonths(input.startMonth, k), contribution: input.monthlyContribution, interest, balance });
  }
  return out;
}

/** First month whose end balance reaches the target, or null if it never does within maxMonths. */
export function targetAchievementMonth(input: Omit<SavingsInput, "months"> & { target: Paise; maxMonths?: number }): YearMonth | null {
  if (input.opening >= input.target) return input.startMonth;
  const i = monthlyRate(input.annualRatePct);
  if (input.monthlyContribution <= 0 && i <= 0) return null;
  let balance = input.opening;
  for (let k = 0; k < (input.maxMonths ?? 1200); k++) {
    balance += roundPaise(balance * i) + input.monthlyContribution;
    if (balance >= input.target) return addMonths(input.startMonth, k);
  }
  return null;
}

/**
 * Smallest whole-paise monthly contribution that reaches the target at the end of the given number of months
 * (the same month-by-month rule as projectSavings). 0 when the opening balance already gets there.
 */
export function requiredMonthlyContribution(input: { opening: Paise; target: Paise; months: number; annualRatePct?: number }): Paise {
  assertPaise(input.opening, "opening");
  assertPaise(input.target, "target");
  if (!Number.isInteger(input.months) || input.months < 1) throw new RangeError("months must be at least 1");
  const reaches = (c: Paise) => {
    const s = projectSavings({ opening: input.opening, monthlyContribution: c, annualRatePct: input.annualRatePct, startMonth: "2000-01", months: input.months });
    return s[s.length - 1]!.balance >= input.target;
  };
  if (reaches(0)) return 0;
  // Closed form as a starting point, then settle on the exact paise with the real rule.
  const i = monthlyRate(input.annualRatePct);
  const g = (1 + i) ** input.months;
  const guess = i === 0 ? (input.target - input.opening) / input.months : (input.target - input.opening * g) / ((g - 1) / i);
  let c = Math.max(0, Math.floor(guess) - 2);
  while (!reaches(c)) c++;
  return c;
}

/** 0 to 100, one decimal. A target of 0 counts as complete. */
export function goalProgressPct(current: Paise, target: Paise): number {
  if (target <= 0) return 100;
  return Math.round(Math.min(1, Math.max(0, current / target)) * 1000) / 10;
}

/** Fixed deposit maturity with interest compounded quarterly (the usual bank rule). */
export function fixedDepositMaturity(input: { principal: Paise; annualRatePct: number; months: number }): Paise {
  assertPaise(input.principal, "principal");
  return roundPaise(input.principal * (1 + input.annualRatePct / 400) ** (input.months / 3));
}

/** Recurring deposit maturity: each monthly instalment earns quarterly-compounded interest for the months it stays in. */
export function recurringDepositMaturity(input: { monthlyDeposit: Paise; annualRatePct: number; months: number }): Paise {
  assertPaise(input.monthlyDeposit, "monthlyDeposit");
  let total = 0;
  for (let remaining = input.months; remaining >= 1; remaining--) {
    total += input.monthlyDeposit * (1 + input.annualRatePct / 400) ** (remaining / 3);
  }
  return roundPaise(total);
}

export interface PlanVsActualRow {
  month: YearMonth;
  planned: Paise;
  actual: Paise;
  /** actual minus planned for this month */
  difference: Paise;
  /** running total of differences; negative means behind plan */
  cumulativeDifference: Paise;
}

/** Compare what was meant to be saved each month with what was recorded. Months without a record count as 0 saved. */
export function planVsActual(input: { plannedMonthly: Paise; fromMonth: YearMonth; toMonth: YearMonth; actualByMonth: ReadonlyMap<YearMonth, Paise> | Readonly<Record<string, Paise>> }): PlanVsActualRow[] {
  const get = (m: YearMonth) => (input.actualByMonth instanceof Map ? input.actualByMonth.get(m) : (input.actualByMonth as Record<string, Paise>)[m]) ?? 0;
  const rows: PlanVsActualRow[] = [];
  let cumulative = 0;
  for (let m = input.fromMonth; m <= input.toMonth; m = addMonths(m, 1)) {
    const actual = get(m);
    const difference = actual - input.plannedMonthly;
    cumulative += difference;
    rows.push({ month: m, planned: input.plannedMonthly, actual, difference, cumulativeDifference: cumulative });
  }
  return rows;
}

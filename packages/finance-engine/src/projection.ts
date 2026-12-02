import { type Paise, assertPaise, roundPaise } from "./money.js";
import { type YearMonth, addMonths, monthsBetween, parseYearMonth } from "./month.js";
import { calculateEmi, monthlyRate } from "./loan.js";

/**
 * Month-by-month cash projection across every debt, income and expense.
 * Answers "when does my cash run out?" and "what do I owe each month?" deterministically.
 *
 * Within a month, the order is: income in, living costs out, debt payments out, one-off items,
 * then any external settlements (e.g. PF money paid straight to a lender).
 */

/** A rate that applies from a month onward, e.g. a refinance or a floating-rate reset. */
export interface RatePeriod {
  from: YearMonth;
  annualRatePct: number;
}

interface DebtBase {
  id: string;
  name: string;
  /** Part of each required payment that someone else pays (e.g. parents). Not your cash. */
  othersPayMonthly?: Paise;
  /** Lump sums toward principal. fromCash=false means the money comes from outside your cash (PF, gift). */
  settlements?: ReadonlyArray<{ month: YearMonth; amount: Paise | "full"; fromCash: boolean }>;
}

/** Reducing-balance loan with a fixed EMI (land loan, vehicle loan). */
export interface EmiDebt extends DebtBase {
  kind: "emi";
  balance: Paise;
  rates: readonly RatePeriod[];
  emi: Paise;
  /** If the rate changes, recompute EMI over the remaining months instead of keeping it. */
  tenureMonthsLeft?: number;
}

/** Fixed instalments with no known rate (family borrowing, informal debts). Ends at endMonth or when balance hits 0. */
export interface InstalmentDebt extends DebtBase {
  kind: "instalment";
  instalment: Paise;
  endMonth?: YearMonth;
  balance?: Paise;
}

/** Pays only interest every month; principal stays until settled (private finance). */
export interface InterestOnlyDebt extends DebtBase {
  kind: "interest_only";
  balance: Paise;
  rates: readonly RatePeriod[];
}

/** Bullet loan (gold): simple interest accrues and is paid on due months; principal at maturity or by settlement. */
export interface BulletDebt extends DebtBase {
  kind: "bullet";
  balance: Paise;
  rates: readonly RatePeriod[];
  accruedInterest?: Paise;
  /** Months when accrued interest must be paid (e.g. renewal). */
  interestDueMonths: readonly YearMonth[];
  maturityMonth?: YearMonth;
}

/**
 * Construction loan released in stages. Pre-EMI interest on the released amount is paid
 * monthly until emiStartMonth; then a full EMI over tenureMonths (or the given emi).
 */
export interface StagedDebt extends DebtBase {
  kind: "staged";
  sanctioned: Paise;
  /** Cumulative share released by each month, 0..100. */
  disbursements: ReadonlyArray<{ month: YearMonth; cumulativePct: number }>;
  rates: readonly RatePeriod[];
  emiStartMonth: YearMonth;
  tenureMonths: number;
  emi?: Paise;
}

export type ProjectionDebt = EmiDebt | InstalmentDebt | InterestOnlyDebt | BulletDebt | StagedDebt;

export interface CashLine {
  name: string;
  amount: Paise;
  from?: YearMonth;
  to?: YearMonth;
  /** Yearly growth (raise or inflation) applied every `growthMonth` from `growthFrom`. */
  growthPctPerYear?: number;
  growthMonth?: number;
  growthFrom?: YearMonth;
}

export interface OneOff {
  month: YearMonth;
  name: string;
  /** Positive = money in, negative = money out. */
  amount: Paise;
}

export interface ProjectionInput {
  startMonth: YearMonth;
  months: number;
  openingCash: Paise;
  incomes: readonly CashLine[];
  /** Living costs and set-asides (household, premiums saved monthly, subscriptions). */
  expenses: readonly CashLine[];
  oneOffs?: readonly OneOff[];
  debts: readonly ProjectionDebt[];
  /** Cash below this triggers a reserve warning. */
  minReserve?: Paise;
}

export interface DebtMonth {
  id: string;
  /** What you paid from your cash this month (excludes others' share and external settlements). */
  paid: Paise;
  interest: Paise;
  balance: Paise;
  closed: boolean;
}

export interface ProjectionMonth {
  month: YearMonth;
  income: Paise;
  expenses: Paise;
  /** Regular monthly debt payments from your cash. Bullet-loan dues are counted in oneOffs. */
  debtPayments: Paise;
  commitments: Paise;
  surplus: Paise;
  oneOffs: Paise;
  oneOffNames: string[];
  cashEnd: Paise;
  debts: DebtMonth[];
  flags: Array<"deficit" | "negative_cash" | "below_reserve">;
}

export interface ProjectionResult {
  months: ProjectionMonth[];
  firstDeficitMonth: YearMonth | null;
  firstNegativeCashMonth: YearMonth | null;
  lowestCash: { month: YearMonth; cash: Paise } | null;
  totalInterest: Paise;
}

function inRange(m: YearMonth, from?: YearMonth, to?: YearMonth): boolean {
  return (!from || m >= from) && (!to || m <= to);
}

export function rateAt(rates: readonly RatePeriod[], m: YearMonth): number {
  let rate: number | undefined;
  for (const r of [...rates].sort((a, b) => a.from.localeCompare(b.from))) {
    if (r.from <= m) rate = r.annualRatePct;
  }
  if (rate === undefined) {
    const first = rates[0];
    if (!first) throw new RangeError("A debt needs at least one rate");
    rate = first.annualRatePct;
  }
  return rate;
}

function lineAmount(line: CashLine, m: YearMonth): Paise {
  if (!inRange(m, line.from, line.to)) return 0;
  assertPaise(line.amount, line.name);
  if (!line.growthPctPerYear) return line.amount;
  const growthMonth = line.growthMonth ?? 4;
  const start = line.growthFrom ?? line.from ?? m;
  // Count growth steps: each `growthMonth` on or after `start`, up to and including m.
  let steps = 0;
  const { year: sy } = parseYearMonth(start);
  const { year: my } = parseYearMonth(m);
  for (let y = sy; y <= my; y++) {
    const step = `${y}-${String(growthMonth).padStart(2, "0")}`;
    if (step >= start && step <= m) steps++;
  }
  return roundPaise(line.amount * Math.pow(1 + line.growthPctPerYear / 100, steps));
}

interface DebtState {
  def: ProjectionDebt;
  balance: Paise;
  accrued: Paise;
  emi: Paise | null;
  lastRate: number | null;
  closed: boolean;
  startMonth: YearMonth;
}

function disbursedPct(d: StagedDebt, m: YearMonth): number {
  let pct = 0;
  for (const s of d.disbursements) if (s.month <= m) pct = Math.max(pct, s.cumulativePct);
  return pct;
}

function stepDebt(s: DebtState, m: YearMonth): { paid: Paise; othersPaid: Paise; interest: Paise } {
  const d = s.def;
  if (s.closed) return { paid: 0, othersPaid: 0, interest: 0 };
  let due = 0;
  let interest = 0;

  switch (d.kind) {
    case "emi": {
      const rate = rateAt(d.rates, m);
      if (s.lastRate !== null && rate !== s.lastRate && d.tenureMonthsLeft !== undefined) {
        const left = d.tenureMonthsLeft - monthsBetween(s.startMonth, m);
        if (left > 0) s.emi = calculateEmi(s.balance, rate, left);
      }
      s.lastRate = rate;
      interest = roundPaise(s.balance * monthlyRate(rate));
      due = Math.min(s.balance + interest, s.emi ?? d.emi);
      s.balance = s.balance + interest - due;
      break;
    }
    case "instalment": {
      if (d.endMonth && m > d.endMonth) { s.closed = true; return { paid: 0, othersPaid: 0, interest: 0 }; }
      due = d.balance !== undefined ? Math.min(s.balance, d.instalment) : d.instalment;
      if (d.balance !== undefined) s.balance -= due;
      if (d.endMonth && m === d.endMonth) s.balance = 0;
      break;
    }
    case "interest_only": {
      interest = roundPaise(s.balance * monthlyRate(rateAt(d.rates, m)));
      due = interest;
      break;
    }
    case "bullet": {
      interest = roundPaise(s.balance * monthlyRate(rateAt(d.rates, m)));
      s.accrued += interest;
      if (d.interestDueMonths.includes(m)) { due += s.accrued; s.accrued = 0; }
      if (d.maturityMonth === m) { due += s.balance + s.accrued; s.balance = 0; s.accrued = 0; }
      break;
    }
    case "staged": {
      const rate = rateAt(d.rates, m);
      const released = roundPaise((d.sanctioned * disbursedPct(d, m)) / 100);
      if (m < d.emiStartMonth) {
        s.balance = released;
        interest = roundPaise(released * monthlyRate(rate));
        due = interest;
      } else {
        if (s.emi === null || (s.lastRate !== null && rate !== s.lastRate)) {
          const left = d.tenureMonths - monthsBetween(d.emiStartMonth, m);
          s.emi = m === d.emiStartMonth && d.emi !== undefined ? d.emi : calculateEmi(s.balance || released, rate, left);
          if (s.balance === 0) s.balance = released;
        }
        interest = roundPaise(s.balance * monthlyRate(rate));
        due = Math.min(s.balance + interest, s.emi);
        s.balance = s.balance + interest - due;
      }
      s.lastRate = rate;
      break;
    }
  }

  const othersPaid = Math.min(due, d.othersPayMonthly ?? 0);
  if (d.kind !== "staged" && d.kind !== "instalment" && s.balance === 0 && s.accrued === 0) s.closed = true;
  if (d.kind === "instalment" && d.balance !== undefined && s.balance === 0) s.closed = true;
  if (d.kind === "instalment" && d.endMonth === m) s.closed = true;
  if (d.kind === "staged" && m >= d.emiStartMonth && s.balance === 0) s.closed = true;
  return { paid: due - othersPaid, othersPaid, interest };
}

export function projectCashFlow(input: ProjectionInput): ProjectionResult {
  assertPaise(input.openingCash, "openingCash");
  const states: DebtState[] = input.debts.map((def) => {
    const balance =
      def.kind === "staged" ? 0 : def.kind === "instalment" ? (def.balance ?? 0) : def.balance;
    return {
      def,
      balance,
      accrued: def.kind === "bullet" ? (def.accruedInterest ?? 0) : 0,
      emi: def.kind === "emi" ? def.emi : null,
      lastRate: null,
      closed: false,
      startMonth: input.startMonth,
    };
  });

  let cash = input.openingCash;
  const months: ProjectionMonth[] = [];
  let totalInterest = 0;

  for (let i = 0; i < input.months; i++) {
    const m = addMonths(input.startMonth, i);
    const income = input.incomes.reduce((t, l) => t + lineAmount(l, m), 0);
    const expenses = input.expenses.reduce((t, l) => t + lineAmount(l, m), 0);

    const debtMonths: DebtMonth[] = [];
    let debtPayments = 0;
    let oneOffs = 0;
    const oneOffNames: string[] = [];

    for (const s of states) {
      const { paid, interest } = stepDebt(s, m);
      // Bullet dues are irregular lumps, so they show with one-off items rather than monthly commitments.
      if (s.def.kind === "bullet") {
        if (paid > 0) { oneOffs -= paid; oneOffNames.push(`${s.def.name} due`); }
      } else {
        debtPayments += paid;
      }
      totalInterest += interest;
      // Settlements after the month's regular payment.
      for (const st of s.def.settlements ?? []) {
        if (st.month !== m || s.closed) continue;
        const owed = s.balance + s.accrued;
        const amount = st.amount === "full" ? owed : Math.min(owed, st.amount);
        // Accrued interest is cleared before principal.
        const toAccrued = Math.min(s.accrued, amount);
        s.accrued -= toAccrued;
        s.balance -= Math.min(s.balance, amount - toAccrued);
        if (st.fromCash) { oneOffs -= amount; oneOffNames.push(`Settle ${s.def.name}`); }
        if (s.balance === 0 && s.accrued === 0) s.closed = true;
      }
      debtMonths.push({ id: s.def.id, paid, interest, balance: s.balance + s.accrued, closed: s.closed });
    }

    for (const o of input.oneOffs ?? []) {
      if (o.month !== m) continue;
      assertPaise(o.amount, o.name);
      oneOffs += o.amount;
      oneOffNames.push(o.name);
    }

    const commitments = expenses + debtPayments;
    const surplus = income - commitments;
    cash += surplus + oneOffs;

    const flags: ProjectionMonth["flags"] = [];
    if (surplus < 0) flags.push("deficit");
    if (cash < 0) flags.push("negative_cash");
    else if (input.minReserve !== undefined && cash < input.minReserve) flags.push("below_reserve");

    months.push({ month: m, income, expenses, debtPayments, commitments, surplus, oneOffs, oneOffNames, cashEnd: cash, debts: debtMonths, flags });
  }

  const lowest = months.reduce<ProjectionMonth | null>((lo, x) => (!lo || x.cashEnd < lo.cashEnd ? x : lo), null);
  return {
    months,
    firstDeficitMonth: months.find((x) => x.flags.includes("deficit"))?.month ?? null,
    firstNegativeCashMonth: months.find((x) => x.flags.includes("negative_cash"))?.month ?? null,
    lowestCash: lowest ? { month: lowest.month, cash: lowest.cashEnd } : null,
    totalInterest,
  };
}

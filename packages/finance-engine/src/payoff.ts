import { type Paise, assertPaise, roundPaise } from "./money.js";
import { type YearMonth, addMonths } from "./month.js";
import { monthlyInterest } from "./loan.js";

export type Strategy = "avalanche" | "snowball" | "custom" | "cashflow" | "hybrid";

export interface PayoffDebt {
  id: string;
  name: string;
  balance: Paise;
  annualRatePct: number;
  /** Required monthly payment (EMI, minimum due, or interest-only amount). Never skipped. */
  minPayment: Paise;
  /** Charge on prepaid principal, as a percent of the prepaid amount (e.g. 2 for 2%). */
  prepaymentChargePct?: number;
  /** Set for debts that must not be prepaid (e.g. lock-in period). */
  noPrepayment?: boolean;
}

export interface Scenario {
  strategy: Strategy;
  startMonth: YearMonth;
  /** Extra money available every month beyond minimum payments. */
  extraMonthly?: Paise;
  /** One-time payments (bonus, asset sale). Only confirmed money should go here. */
  lumpSums?: ReadonlyArray<{ month: YearMonth; amount: Paise }>;
  /** For strategy "custom": debt ids, highest priority first. */
  customOrder?: readonly string[];
  /** Add the minimum payment of a closed debt to the extra pool (default true). */
  rollover?: boolean;
  maxMonths?: number;
}

export interface DebtOutcome {
  id: string;
  name: string;
  payoffMonth: YearMonth | null;
  interestPaid: Paise;
  prepaymentCharges: Paise;
}

export interface MonthSnapshot {
  month: YearMonth;
  totalBalance: Paise;
  interest: Paise;
  paid: Paise;
}

export interface PayoffResult {
  debtFreeMonth: YearMonth | null;
  months: number;
  totalInterest: Paise;
  totalPrepaymentCharges: Paise;
  totalPaid: Paise;
  debts: DebtOutcome[];
  timeline: MonthSnapshot[];
  warnings: string[];
}

/** Hybrid: clear any debt that the current extra budget can close within this many months first. */
export const HYBRID_QUICK_WIN_MONTHS = 3;

function priority(
  debts: ReadonlyArray<PayoffDebt & { balance: Paise }>,
  scenario: Scenario,
  monthlyBudget: Paise,
): string[] {
  const open = debts.filter((d) => d.balance > 0 && !d.noPrepayment);
  const byRate = (a: PayoffDebt, b: PayoffDebt) =>
    b.annualRatePct - a.annualRatePct || a.balance - b.balance || a.id.localeCompare(b.id);
  const byBalance = (a: PayoffDebt, b: PayoffDebt) =>
    a.balance - b.balance || b.annualRatePct - a.annualRatePct || a.id.localeCompare(b.id);
  switch (scenario.strategy) {
    case "avalanche":
      return [...open].sort(byRate).map((d) => d.id);
    case "snowball":
      return [...open].sort(byBalance).map((d) => d.id);
    case "cashflow":
      // Free up the most monthly commitment per rupee repaid.
      return [...open]
        .sort((a, b) => b.minPayment / b.balance - a.minPayment / a.balance || byRate(a, b))
        .map((d) => d.id);
    case "hybrid": {
      const limit = monthlyBudget * HYBRID_QUICK_WIN_MONTHS;
      const quick = open.filter((d) => d.balance <= limit).sort(byBalance);
      const rest = open.filter((d) => d.balance > limit).sort(byRate);
      return [...quick, ...rest].map((d) => d.id);
    }
    case "custom": {
      const order = scenario.customOrder ?? [];
      const rank = (id: string) => {
        const i = order.indexOf(id);
        return i === -1 ? Number.MAX_SAFE_INTEGER : i;
      };
      return [...open].sort((a, b) => rank(a.id) - rank(b.id) || byRate(a, b)).map((d) => d.id);
    }
  }
}

export function simulatePayoff(input: readonly PayoffDebt[], scenario: Scenario): PayoffResult {
  const maxMonths = scenario.maxMonths ?? 600;
  const rollover = scenario.rollover ?? true;
  const extraMonthly = scenario.extraMonthly ?? 0;
  assertPaise(extraMonthly, "extraMonthly");
  const warnings: string[] = [];

  const debts = input.map((d) => {
    assertPaise(d.balance, `${d.name} balance`);
    assertPaise(d.minPayment, `${d.name} minPayment`);
    const firstInterest = monthlyInterest(d.balance, d.annualRatePct);
    if (d.balance > 0 && d.minPayment < firstInterest) {
      warnings.push(`${d.name}: the monthly payment does not cover interest, so the balance grows unless extra is paid.`);
    }
    return { ...d, interestPaid: 0, charges: 0, payoffMonth: null as YearMonth | null };
  });

  const lumps = new Map<YearMonth, Paise>();
  for (const l of scenario.lumpSums ?? []) {
    assertPaise(l.amount, "lump sum");
    lumps.set(l.month, (lumps.get(l.month) ?? 0) + l.amount);
  }

  // With rollover the total monthly commitment stays constant: when a debt closes,
  // its minimum payment moves to the next debt in priority order.
  const allMinimums = debts.reduce((s, d) => s + (d.balance > 0 ? d.minPayment : 0), 0);
  let totalPaid = 0;
  const timeline: MonthSnapshot[] = [];
  let month = scenario.startMonth;

  for (let i = 0; i < maxMonths && debts.some((d) => d.balance > 0); i++) {
    month = addMonths(scenario.startMonth, i);
    let monthInterest = 0;
    let requiredPaid = 0;
    let openMinimums = 0;

    // 1. Accrue interest and make every required payment first. These are never skipped.
    for (const d of debts) {
      if (d.balance <= 0) continue;
      openMinimums += d.minPayment;
      const interest = monthlyInterest(d.balance, d.annualRatePct);
      d.balance += interest;
      d.interestPaid += interest;
      monthInterest += interest;
      const pay = Math.min(d.balance, d.minPayment);
      d.balance -= pay;
      requiredPaid += pay;
      if (d.balance === 0) d.payoffMonth = month;
    }

    // 2. Spread the remaining budget across debts in strategy priority.
    const recurringExtra = extraMonthly + (rollover ? allMinimums - openMinimums : 0);
    const unusedMinimums = rollover ? openMinimums - requiredPaid : 0;
    let pool = recurringExtra + unusedMinimums + (lumps.get(month) ?? 0);
    let extraPaid = 0;
    for (const id of priority(debts, scenario, recurringExtra)) {
      if (pool <= 0) break;
      const d = debts.find((x) => x.id === id)!;
      const chargePct = d.prepaymentChargePct ?? 0;
      // Prepaying X of principal costs X * (1 + c/100); never spend more than the pool.
      const principal = Math.min(d.balance, Math.floor(pool / (1 + chargePct / 100)));
      if (principal <= 0) continue;
      const charge = roundPaise((principal * chargePct) / 100);
      d.balance -= principal;
      d.charges += charge;
      pool -= principal + charge;
      extraPaid += principal + charge;
      if (d.balance === 0) d.payoffMonth = month;
    }

    totalPaid += requiredPaid + extraPaid;
    timeline.push({
      month,
      totalBalance: debts.reduce((s, d) => s + d.balance, 0),
      interest: monthInterest,
      paid: requiredPaid + extraPaid,
    });
  }

  const allClear = debts.every((d) => d.balance === 0);
  if (!allClear) warnings.push(`Not all debts are repaid within ${maxMonths} months.`);

  return {
    debtFreeMonth: allClear ? (timeline.length ? month : scenario.startMonth) : null,
    months: timeline.length,
    totalInterest: debts.reduce((s, d) => s + d.interestPaid, 0),
    totalPrepaymentCharges: debts.reduce((s, d) => s + d.charges, 0),
    totalPaid,
    debts: debts.map((d) => ({
      id: d.id,
      name: d.name,
      payoffMonth: d.payoffMonth,
      interestPaid: d.interestPaid,
      prepaymentCharges: d.charges,
    })),
    timeline,
    warnings,
  };
}

export interface ScenarioComparison {
  baseline: PayoffResult;
  scenario: PayoffResult;
  interestSaved: Paise;
  monthsSaved: number | null;
}

/** Compare a scenario against paying only the required minimums with no rollover. */
export function compareWithBaseline(debts: readonly PayoffDebt[], scenario: Scenario): ScenarioComparison {
  const baseline = simulatePayoff(debts, {
    strategy: "avalanche",
    startMonth: scenario.startMonth,
    extraMonthly: 0,
    rollover: false,
    maxMonths: scenario.maxMonths,
  });
  const result = simulatePayoff(debts, scenario);
  return {
    baseline,
    scenario: result,
    interestSaved: baseline.totalInterest + baseline.totalPrepaymentCharges - result.totalInterest - result.totalPrepaymentCharges,
    monthsSaved:
      baseline.debtFreeMonth && result.debtFreeMonth ? baseline.months - result.months : null,
  };
}

/**
 * Smallest extra monthly amount (to the nearest step) that makes all debts clear by targetMonth.
 * Returns null if even maxExtra is not enough.
 */
export function requiredExtraForTarget(
  debts: readonly PayoffDebt[],
  scenario: Omit<Scenario, "extraMonthly">,
  targetMonth: YearMonth,
  maxExtra: Paise,
  step: Paise = 100_00,
): Paise | null {
  const meets = (extra: Paise) => {
    const r = simulatePayoff(debts, { ...scenario, extraMonthly: extra });
    return r.debtFreeMonth !== null && r.debtFreeMonth <= targetMonth;
  };
  if (!meets(maxExtra)) return null;
  let lo = 0;
  let hi = Math.ceil(maxExtra / step);
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (meets(mid * step)) hi = mid;
    else lo = mid + 1;
  }
  return lo * step;
}

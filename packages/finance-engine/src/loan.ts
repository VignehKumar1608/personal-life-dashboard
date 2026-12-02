import { type Paise, assertPaise, roundPaise } from "./money.js";
import { type YearMonth, addMonths } from "./month.js";

export function monthlyRate(annualRatePct: number): number {
  if (!(annualRatePct >= 0)) throw new RangeError("Interest rate must be >= 0");
  return annualRatePct / 12 / 100;
}

/** Monthly interest on a balance, rounded to paise. */
export function monthlyInterest(balance: Paise, annualRatePct: number): Paise {
  return roundPaise(balance * monthlyRate(annualRatePct));
}

/** Standard reducing-balance EMI. */
export function calculateEmi(principal: Paise, annualRatePct: number, tenureMonths: number): Paise {
  assertPaise(principal, "principal");
  if (!Number.isInteger(tenureMonths) || tenureMonths <= 0) {
    throw new RangeError("Tenure must be a positive whole number of months");
  }
  const r = monthlyRate(annualRatePct);
  if (r === 0) return Math.ceil(principal / tenureMonths);
  const f = Math.pow(1 + r, tenureMonths);
  return roundPaise((principal * r * f) / (f - 1));
}

export interface ScheduleInput {
  principal: Paise;
  annualRatePct: number;
  /** First month a payment is due. */
  firstPaymentMonth: YearMonth;
  /** Fixed EMI. If omitted, it is derived from tenureMonths. */
  emi?: Paise;
  tenureMonths?: number;
  /** Interest-only loan: pays interest monthly, principal at maturity (tenureMonths) or never. */
  interestOnly?: boolean;
  /** Extra principal paid in a month, keyed by YYYY-MM. */
  prepayments?: Readonly<Record<YearMonth, Paise>>;
  /** Safety cap on schedule length. */
  maxMonths?: number;
}

export interface ScheduleRow {
  month: YearMonth;
  openingBalance: Paise;
  interest: Paise;
  principal: Paise;
  prepayment: Paise;
  payment: Paise;
  closingBalance: Paise;
}

export interface Schedule {
  rows: ScheduleRow[];
  emi: Paise;
  totalInterest: Paise;
  totalPaid: Paise;
  /** Month of the final payment, or null if the loan does not close within maxMonths. */
  completionMonth: YearMonth | null;
}

export class NegativeAmortizationError extends Error {
  constructor(public readonly emi: Paise, public readonly firstInterest: Paise) {
    super(`EMI ${emi} does not cover the monthly interest ${firstInterest}; the loan would never be repaid`);
  }
}

export function buildSchedule(input: ScheduleInput): Schedule {
  assertPaise(input.principal, "principal");
  const maxMonths = input.maxMonths ?? 600;
  const prepayments = input.prepayments ?? {};
  const rows: ScheduleRow[] = [];
  let balance = input.principal;
  let totalInterest = 0;
  let totalPaid = 0;

  let emi: Paise;
  if (input.interestOnly) {
    emi = monthlyInterest(input.principal, input.annualRatePct);
  } else if (input.emi !== undefined) {
    assertPaise(input.emi, "emi");
    emi = input.emi;
  } else if (input.tenureMonths !== undefined) {
    emi = calculateEmi(input.principal, input.annualRatePct, input.tenureMonths);
  } else {
    throw new RangeError("Provide emi, tenureMonths, or interestOnly");
  }

  if (!input.interestOnly) {
    const firstInterest = monthlyInterest(balance, input.annualRatePct);
    if (balance > 0 && emi <= firstInterest) throw new NegativeAmortizationError(emi, firstInterest);
  }

  for (let i = 0; i < maxMonths && balance > 0; i++) {
    const month = addMonths(input.firstPaymentMonth, i);
    const opening = balance;
    const interest = monthlyInterest(opening, input.annualRatePct);
    let principal: Paise;
    if (input.interestOnly) {
      const atMaturity = input.tenureMonths !== undefined && i === input.tenureMonths - 1;
      principal = atMaturity ? opening : 0;
    } else {
      principal = Math.min(opening, emi - interest);
      // EMI rounding leaves a few paise at the end of the tenure; banks fold that into the final EMI.
      const isFinalScheduledEmi = input.tenureMonths !== undefined && i === input.tenureMonths - 1;
      if (isFinalScheduledEmi && opening - principal < input.tenureMonths!) principal = opening;
    }
    const prepayment = Math.min(opening - principal, Math.max(0, prepayments[month] ?? 0));
    const payment = interest + principal + prepayment;
    balance = opening - principal - prepayment;
    totalInterest += interest;
    totalPaid += payment;
    rows.push({ month, openingBalance: opening, interest, principal, prepayment, payment, closingBalance: balance });
  }

  const last = rows[rows.length - 1];
  return {
    rows,
    emi,
    totalInterest,
    totalPaid,
    completionMonth: balance === 0 ? (last?.month ?? input.firstPaymentMonth) : null,
  };
}

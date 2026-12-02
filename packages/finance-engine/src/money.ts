/**
 * All money is stored as integer paise (1 INR = 100 paise) so that sums are exact.
 * Rates are annual percentages (e.g. 10.5 means 10.5% p.a.).
 */
export type Paise = number;

export function assertPaise(value: number, label = "amount"): void {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`${label} must be an integer number of paise, got ${value}`);
  }
}

/** Round half away from zero to whole paise. Used for every interest computation. */
export function roundPaise(value: number): Paise {
  const r = Math.sign(value) * Math.round(Math.abs(value));
  return r === 0 ? 0 : r; // normalise -0
}

export function rupees(amount: number): Paise {
  return roundPaise(amount * 100);
}

export function toRupees(paise: Paise): number {
  return paise / 100;
}

const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });

/** Formats paise in Indian digit grouping, e.g. ₹12,34,567.00 */
export function formatINR(paise: Paise): string {
  return inr.format(paise / 100);
}

export function sum(values: readonly Paise[]): Paise {
  let total = 0;
  for (const v of values) total += v;
  return total;
}

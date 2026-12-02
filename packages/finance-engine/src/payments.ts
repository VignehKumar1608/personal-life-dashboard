import { type Paise, assertPaise } from "./money.js";

export type PaymentStatus = "pending" | "paid" | "overdue";

export interface PaymentRecord {
  /** Stable id from a bank import or receipt, if known. */
  externalRef?: string;
  debtId: string;
  /** ISO date YYYY-MM-DD */
  date: string;
  amount: Paise;
  status: PaymentStatus;
}

/**
 * Key used to stop the same payment being counted twice (DB unique index uses the same rule).
 * Imported rows use their bank reference; manual entries use debt + date + amount.
 */
export function paymentDedupeKey(p: PaymentRecord): string {
  assertPaise(p.amount, "payment amount");
  return p.externalRef ? `ref:${p.debtId}:${p.externalRef.trim().toLowerCase()}` : `man:${p.debtId}:${p.date}:${p.amount}`;
}

/** Merge incoming payments into existing ones; duplicates are reported, not added. */
export function mergePayments(existing: readonly PaymentRecord[], incoming: readonly PaymentRecord[]) {
  const seen = new Set(existing.map(paymentDedupeKey));
  const added: PaymentRecord[] = [];
  const duplicates: PaymentRecord[] = [];
  for (const p of incoming) {
    const key = paymentDedupeKey(p);
    if (seen.has(key)) duplicates.push(p);
    else { seen.add(key); added.push(p); }
  }
  return { added, duplicates };
}

/** A pending payment past its due date (both ISO dates, Asia/Kolkata calendar) is overdue. */
export function effectiveStatus(status: PaymentStatus, dueDate: string, today: string): PaymentStatus {
  if (status === "paid") return "paid";
  return today > dueDate ? "overdue" : "pending";
}

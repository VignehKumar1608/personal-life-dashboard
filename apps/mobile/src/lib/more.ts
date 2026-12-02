/** Small pure helpers for the extra screens, kept apart from the UI so they can be tested. */

export const isYmd = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(new Date(`${s}T00:00:00Z`).getTime()) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

/** A due date typed by hand: blank is fine, anything else must be a real YYYY-MM-DD date. */
export function parseOptionalDate(input: string): { ok: true; value: string | null } | { ok: false; error: string } {
  const v = input.trim();
  if (!v) return { ok: true, value: null };
  return isYmd(v) ? { ok: true, value: v } : { ok: false, error: "Enter the date as YYYY-MM-DD, for example 2027-03-15" };
}

const STAGES: Record<string, string> = { WISHLIST: "Wishlist", APPLIED: "Applied", INTERVIEWING: "Interviewing", OFFER: "Offer", ACCEPTED: "Accepted", REJECTED: "Rejected", WITHDRAWN: "Withdrawn" };
export const stageLabel = (s: string) => STAGES[s] ?? s;

const KINDS: Record<string, string> = {
  savings_account: "Savings account", fd: "Fixed deposit", rd: "Recurring deposit", mutual_fund: "Mutual fund", stock: "Stocks", gold: "Gold", ppf_epf: "PPF / EPF", other: "Other",
  emergency_fund: "Emergency fund", debt_repayment: "Debt repayment", home_construction: "Home construction", insurance: "Insurance premiums", family: "Family expenses", education: "Children's education", retirement: "Retirement", custom: "Other goal",
};
export const kindLabel = (k: string) => KINDS[k] ?? k;

export const progressWidth = (pct: number) => `${Math.max(0, Math.min(100, Math.round(pct)))}%` as `${number}%`;

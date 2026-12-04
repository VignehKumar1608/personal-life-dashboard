export const COMMITMENT_CATEGORIES: [string, string][] = [
  ["eb_bill", "EB bill"], ["gas", "Gas"], ["water", "Water"], ["internet", "Internet"], ["mobile", "Mobile"], ["school_fee", "School / term fee"],
  ["insurance", "Insurance renewal"], ["rent", "Rent"], ["subscription", "Subscription"], ["tax", "Tax"], ["other", "Other"],
];
export const FREQUENCIES: [string, string][] = [["monthly", "Every month"], ["quarterly", "Every 3 months"], ["half_yearly", "Every 6 months"], ["yearly", "Every year"], ["once", "One time"]];
export const categoryLabel = (k: string) => COMMITMENT_CATEGORIES.find(([c]) => c === k)?.[1] ?? k;
export const frequencyLabel = (k: string) => FREQUENCIES.find(([c]) => c === k)?.[1] ?? k;

export interface Commitment { id: string; title: string; category: string; amount: number; frequency: string; dueDay: number; anchorMonth: string | null; active: boolean; notes: string | null }
export interface CommitmentItem extends Commitment { month: string; dueDate: string; status: "paid" | "due" | "overdue"; paidAmount: number | null; paidOn: string | null }
export interface CommitmentMonth {
  month: string; today: string; items: CommitmentItem[]; others: Commitment[];
  totals: { planned: number; paid: number; remaining: number; count: number; paidCount: number; overdueCount: number };
}
export const shiftMonth = (ym: string, n: number) => {
  const [y, m] = ym.split("-").map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};

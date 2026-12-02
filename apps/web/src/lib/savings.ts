export const GOAL_KINDS: [string, string][] = [
  ["emergency_fund", "Emergency fund"], ["debt_repayment", "Debt repayment"], ["home_construction", "Home construction"], ["insurance", "Insurance premiums"],
  ["family", "Family expenses"], ["education", "Children's education"], ["retirement", "Retirement"], ["custom", "Other goal"],
];
export const INVESTMENT_KINDS: [string, string][] = [
  ["savings_account", "Savings account"], ["fd", "Fixed deposit"], ["rd", "Recurring deposit"], ["mutual_fund", "Mutual fund"], ["stock", "Stocks"], ["gold", "Gold"], ["ppf_epf", "PPF / EPF"], ["other", "Other"],
];
export const KIND_LABEL: Record<string, string> = Object.fromEntries([...GOAL_KINDS, ...INVESTMENT_KINDS]);

export interface Goal {
  id: string; name: string; kind: string; targetAmount: number; targetDate: string | null; monthlyContribution: number; expectedAnnualRatePct: number | null;
  current: number; progressPct: number; remaining: number; monthsLeft: number | null; requiredMonthly: number; shortfallMonthly: number;
  expectedAchievementMonth: string | null; status: "complete" | "on_track" | "behind" | "no_date" | "archived";
  expected: { byMonth: { month: string; balance: number }[]; byYear: { year: number; balance: number }[] };
  planVsActual: { rows: { month: string; planned: number; actual: number; difference: number; cumulativeDifference: number }[]; behindBy: number };
}
export interface Investment {
  id: string; name: string; kind: string; institution: string | null; investedAmount: number; currentValue: number; valueAsOf: string; annualRatePct: number | null;
  maturityDate: string | null; gain: number; gainPct: number | null; valueAgeDays: number; stale: boolean; maturity: { amount: number; estimated: boolean } | null;
}
export interface SavingsSummary {
  totalInvested: number; totalValue: number; gain: number; gainPct: number | null; byKind: Record<string, number>; staleCount: number; plannedMonthlyContributions: number;
  goals: { id: string; name: string; progressPct: number; current: number; target: number; status: Goal["status"] }[];
}

import type { Field } from "./forms";

const sel = (pairs: [string, string][]) => pairs;

export const TASK_CATEGORIES = sel([["custom", "General"], ["personal", "Personal"], ["health", "Health"], ["career", "Career"], ["construction", "Construction"], ["loan_payment", "Loan"], ["insurance_renewal", "Insurance"]]);
export const TASK_FIELDS: Field[] = [
  { key: "title", label: "What", type: "text", required: true },
  { key: "dueDate", label: "Due date", type: "date" },
  { key: "priority", label: "Priority", type: "select", asNumber: true, defaultValue: "2", options: [["1", "High"], ["2", "Normal"], ["3", "Low"]] },
  { key: "category", label: "Type", type: "select", defaultValue: "custom", options: TASK_CATEGORIES },
  { key: "notes", label: "Notes", type: "multiline" },
  { key: "remind", label: "Remind me on the due date", type: "switch" },
];

export const POLICY_LABELS: Record<string, string> = { HEALTH: "Health", TERM_LIFE: "Term life", VEHICLE: "Vehicle", HOME: "Home", PERSONAL_ACCIDENT: "Personal accident", OTHER: "Other" };
export const POLICY_FIELDS: Field[] = [
  { key: "name", label: "Policy name", type: "text", required: true },
  { key: "provider", label: "Insurer", type: "text", required: true },
  { key: "category", label: "Type", type: "select", options: Object.entries(POLICY_LABELS) },
  { key: "policyNumber", label: "Policy number", type: "text", keepWhenBlank: true, hint: "Stored encrypted. Leave blank to keep what is saved." },
  { key: "policyholder", label: "Policyholder", type: "text" },
  { key: "insuredMembers", label: "Insured members", type: "textlist", hint: "Separate names with commas" },
  { key: "coverAmount", label: "Cover / sum insured", type: "money" },
  { key: "premiumAmount", label: "Premium", type: "money" },
  { key: "premiumFrequency", label: "Premium frequency", type: "select", defaultValue: "yearly", options: [["yearly", "Yearly"], ["half_yearly", "Half-yearly"], ["quarterly", "Quarterly"], ["monthly", "Monthly"], ["single", "Single"]] },
  { key: "renewalDate", label: "Renewal date", type: "date" },
  { key: "nominee", label: "Nominee", type: "text", keepWhenBlank: true },
  { key: "customerCare", label: "Customer care", type: "text" },
  { key: "reminderOffsets", label: "Remind me (days before)", type: "numlist", keepWhenBlank: true, hint: "For example 90, 30, 7, 1, 0, -3. Negative means after.", placeholder: "90, 30, 7, 1, 0" },
];

export const GOAL_KINDS: [string, string][] = [
  ["emergency_fund", "Emergency fund"], ["debt_repayment", "Debt repayment"], ["home_construction", "Home construction"], ["insurance", "Insurance premiums"],
  ["family", "Family expenses"], ["education", "Children's education"], ["retirement", "Retirement"], ["custom", "Other goal"],
];
export const INVESTMENT_KINDS: [string, string][] = [
  ["savings_account", "Savings account"], ["fd", "Fixed deposit"], ["rd", "Recurring deposit"], ["mutual_fund", "Mutual fund"], ["stock", "Stocks"], ["gold", "Gold"], ["ppf_epf", "PPF / EPF"], ["other", "Other"],
];
export const SAVINGS_LABEL: Record<string, string> = Object.fromEntries([...GOAL_KINDS, ...INVESTMENT_KINDS]);

export const GOAL_FIELDS: Field[] = [
  { key: "name", label: "Name", type: "text", required: true, placeholder: "e.g. Emergency fund" },
  { key: "kind", label: "Type", type: "select", defaultValue: "custom", options: GOAL_KINDS },
  { key: "targetAmount", label: "Target amount", type: "money", required: true },
  { key: "targetDate", label: "Target date", type: "date" },
  { key: "openingAmount", label: "Already saved", type: "money", keepWhenBlank: true },
  { key: "monthlyContribution", label: "Planned per month", type: "money", keepWhenBlank: true },
  { key: "expectedAnnualRatePct", label: "Expected return a year, %", type: "number" },
  { key: "notes", label: "Notes", type: "multiline" },
];
export const CONTRIBUTION_FIELDS: Field[] = [
  { key: "amount", label: "Amount", type: "money", required: true },
  { key: "direction", label: "Type", type: "select", options: [["add", "Saved"], ["withdraw", "Withdrew"]] },
  { key: "month", label: "Month (optional)", type: "month", placeholder: "2027-03" },
];
export const INVESTMENT_FIELDS: Field[] = [
  { key: "name", label: "Name", type: "text", required: true },
  { key: "kind", label: "Type", type: "select", defaultValue: "savings_account", options: INVESTMENT_KINDS },
  { key: "institution", label: "Bank or fund house", type: "text" },
  { key: "investedAmount", label: "Amount put in", type: "money", required: true },
  { key: "currentValue", label: "Value today", type: "money", required: true },
  { key: "annualRatePct", label: "Interest rate a year, %", type: "number" },
  { key: "startDate", label: "Start date", type: "date" },
  { key: "maturityDate", label: "Maturity date", type: "date", hint: "A maturity date creates a reminder." },
  { key: "monthlyAmount", label: "Monthly deposit (RD or SIP)", type: "money" },
];
export const VALUE_FIELDS: Field[] = [{ key: "value", label: "New value", type: "money", required: true }];

export const REMINDER_CATEGORY: Record<string, string> = {
  loan_payment: "Loan", card_payment: "Card", insurance_renewal: "Insurance", construction: "Construction", health: "Health",
  career: "Career", personal: "Personal", document_expiry: "Document", custom: "Custom",
};
export const REPEAT_OPTIONS: [string, string][] = [["", "Once"], ["FREQ=DAILY", "Every day"], ["FREQ=WEEKLY", "Every week"], ["FREQ=MONTHLY", "Every month"], ["FREQ=YEARLY", "Every year"]];
export const REMINDER_FIELDS: Field[] = [
  { key: "title", label: "What", type: "text", required: true },
  { key: "dueAt", label: "Date", type: "date", required: true },
  { key: "rrule", label: "Repeat", type: "select", defaultValue: "", options: REPEAT_OPTIONS },
  { key: "category", label: "Category", type: "select", defaultValue: "custom", options: Object.entries(REMINDER_CATEGORY).filter(([k]) => !["loan_payment", "card_payment", "insurance_renewal"].includes(k)) },
  { key: "priority", label: "Priority", type: "select", asNumber: true, defaultValue: "2", options: [["1", "High"], ["2", "Normal"], ["3", "Low"]] },
  { key: "offsetsDays", label: "Remind me (days before)", type: "numlist", hint: "Optional. For example 7, 1 as well as the day itself.", placeholder: "0" },
  { key: "fireTime", label: "Time (24-hour)", type: "text", defaultValue: "09:00", placeholder: "09:00" },
];

/** Reminder form → API: "days before" always includes the day itself, and a blank repeat means once. */
export function reminderBody(b: Record<string, unknown>): Record<string, unknown> {
  const before = Array.isArray(b.offsetsDays) ? (b.offsetsDays as number[]) : [];
  const offsets = Array.from(new Set([...before, 0])).sort((a, c) => c - a);
  return { ...b, offsetsDays: offsets, rrule: b.rrule ? b.rrule : null };
}

/** Contribution form → API: a withdrawal is a negative amount. */
export function contributionBody(b: Record<string, unknown>): Record<string, unknown> {
  const { direction, amount, month } = b as { direction?: string; amount: number; month?: string };
  return { amount: direction === "withdraw" ? -amount : amount, ...(month ? { month } : {}) };
}

export const nextYear = (iso: string) => `${Number(iso.slice(0, 4)) + 1}${iso.slice(4, 10)}`;

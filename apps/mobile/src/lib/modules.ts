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

// ----- Health -----
export const METRIC_LABEL: Record<string, string> = { weight: "Weight", blood_pressure: "Blood pressure", blood_sugar: "Blood sugar", heart_rate: "Heart rate", other: "Other" };
export const APPT_FIELDS: Field[] = [
  { key: "title", label: "Appointment", type: "text", required: true, placeholder: "e.g. Dentist check-up" },
  { key: "doctor", label: "Doctor or clinic", type: "text" },
  { key: "date", label: "Date", type: "date", required: true },
  { key: "time", label: "Time (HH:MM)", type: "text", placeholder: "16:30" },
  { key: "notes", label: "Notes", type: "multiline" },
  { key: "remind", label: "Remind me", type: "switch", defaultValue: true },
];
export const MED_FIELDS: Field[] = [
  { key: "name", label: "Medicine", type: "text", required: true },
  { key: "dosage", label: "Dosage", type: "text", placeholder: "e.g. 1 tablet after food" },
  { key: "startDate", label: "Started on", type: "date" },
  { key: "endDate", label: "Ends on", type: "date" },
  { key: "refillDate", label: "Refill by", type: "date" },
  { key: "notes", label: "Notes", type: "multiline" },
];
export const METRIC_FIELDS: Field[] = [
  { key: "kind", label: "Reading", type: "select", defaultValue: "weight", options: Object.entries(METRIC_LABEL) },
  { key: "values", label: "Value", type: "numlist", required: true, hint: "Blood pressure takes two numbers, e.g. 120, 80", placeholder: "72.5" },
  { key: "measuredOn", label: "Measured on", type: "date", required: true },
  { key: "note", label: "Note", type: "text" },
];

export const WEIGHT_GOAL_FIELDS: Field[] = [
  { key: "startKg", label: "Starting weight (kg)", type: "number", required: true, placeholder: "e.g. 92" },
  { key: "targetKg", label: "Goal weight (kg)", type: "number", required: true, placeholder: "e.g. 80" },
  { key: "targetDate", label: "Reach it by (optional)", type: "date" },
];
export const WEIGHT_LOG_FIELDS: Field[] = [
  { key: "kg", label: "Weight today (kg)", type: "number", required: true, placeholder: "e.g. 88.4" },
  { key: "measuredOn", label: "Measured on", type: "date", required: true },
  { key: "note", label: "Note", type: "text", placeholder: "e.g. after a 5 km walk" },
];

// ----- Career -----
export const STAGE_OPTIONS: [string, string][] = [["WISHLIST", "Wishlist"], ["APPLIED", "Applied"], ["INTERVIEWING", "Interviewing"], ["OFFER", "Offer"], ["ACCEPTED", "Accepted"], ["REJECTED", "Rejected"], ["WITHDRAWN", "Withdrawn"]];
export const APPLICATION_FIELDS: Field[] = [
  { key: "company", label: "Company", type: "text", required: true },
  { key: "role", label: "Role", type: "text", required: true },
  { key: "stage", label: "Stage", type: "select", defaultValue: "APPLIED", options: STAGE_OPTIONS },
  { key: "appliedOn", label: "Applied on", type: "date" },
  { key: "nextStep", label: "Next step", type: "text", placeholder: "e.g. Technical round" },
  { key: "nextStepOn", label: "Next step date", type: "date" },
  { key: "notes", label: "Notes", type: "multiline" },
];
export const CERT_FIELDS: Field[] = [
  { key: "name", label: "Certification", type: "text", required: true },
  { key: "issuer", label: "Issued by", type: "text" },
  { key: "issuedOn", label: "Issued on", type: "date" },
  { key: "expiresOn", label: "Expires on", type: "date" },
];

// ----- Knowledge -----
export const NOTE_FIELDS: Field[] = [
  { key: "title", label: "Title", type: "text", required: true },
  { key: "body", label: "Note", type: "multiline" },
  { key: "tags", label: "Tags", type: "textlist", hint: "Separate with commas" },
  { key: "pinned", label: "Pin to the top", type: "switch" },
  { key: "locked", label: "Lock (store encrypted)", type: "switch" },
];

// ----- Documents -----
export const DOC_CATEGORIES: [string, string][] = [
  ["loan_agreement", "Loan agreement"], ["loan_statement", "Loan statement"], ["property", "Property"], ["construction_plan", "Construction plan"],
  ["insurance_policy", "Insurance policy"], ["insurance_receipt", "Insurance receipt"], ["medical_report", "Medical report"], ["prescription", "Prescription"],
  ["employment", "Employment"], ["salary_slip", "Salary slip"], ["tax", "Tax"], ["identity", "Identity"], ["warranty", "Warranty"], ["note", "Note"], ["other", "Other"],
];
export const DOC_LABEL: Record<string, string> = Object.fromEntries(DOC_CATEGORIES);
export const DOC_FIELDS: Field[] = [
  { key: "title", label: "Title", type: "text", required: true },
  { key: "category", label: "Type", type: "select", defaultValue: "other", options: DOC_CATEGORIES },
  { key: "description", label: "Description", type: "multiline" },
  { key: "relatedPerson", label: "Related person", type: "text" },
  { key: "tags", label: "Tags", type: "textlist", hint: "Separate with commas" },
  { key: "expiryDate", label: "Expires on", type: "date" },
];

// ----- Construction -----
export const STAGE_STATUS: [string, string][] = [["NOT_STARTED", "Not started"], ["IN_PROGRESS", "In progress"], ["DONE", "Done"], ["BLOCKED", "Blocked"]];
export const EXPENSE_STATUS: [string, string][] = [["PAID", "Paid"], ["COMMITTED", "Committed"]];
export const STAGE_FIELDS: Field[] = [
  { key: "name", label: "Stage", type: "text", required: true },
  { key: "status", label: "Status", type: "select", defaultValue: "NOT_STARTED", options: STAGE_STATUS },
  { key: "completionPct", label: "Complete, %", type: "int", defaultValue: "0" },
  { key: "plannedStart", label: "Planned start", type: "date" },
  { key: "plannedEnd", label: "Planned end", type: "date" },
  { key: "budget", label: "Budget", type: "money" },
];
/** Categories come from the project, so the expense form is built per project. */
export const expenseFields = (cats: { id: string; name: string }[]): Field[] => [
  { key: "date", label: "Date", type: "date", required: true },
  { key: "amount", label: "Amount", type: "money", required: true },
  { key: "categoryId", label: "Category", type: "select", required: true, options: cats.map((c) => [c.id, c.name] as [string, string]) },
  { key: "status", label: "Status", type: "select", defaultValue: "PAID", options: EXPENSE_STATUS },
  { key: "paymentMethod", label: "Paid by", type: "text", placeholder: "UPI, cheque, cash" },
  { key: "invoiceNumber", label: "Invoice / bill no.", type: "text" },
  { key: "notes", label: "Notes", type: "multiline" },
];
export const MILESTONE_PAY_FIELDS: Field[] = [
  { key: "paidDate", label: "Paid on", type: "date", required: true },
  { key: "amount", label: "Amount paid", type: "money", keepWhenBlank: true, hint: "Leave blank for the full amount" },
  { key: "invoiceNumber", label: "Invoice no.", type: "text", keepWhenBlank: true },
  { key: "paymentMethod", label: "Paid by", type: "text", keepWhenBlank: true },
];
export const PROJECT_FIELDS: Field[] = [
  { key: "name", label: "Project name", type: "text", required: true, placeholder: "e.g. Our house" },
  { key: "location", label: "Location", type: "text" },
  { key: "plotDimensions", label: "Plot size", type: "text", placeholder: "30 x 40 ft" },
  { key: "floors", label: "Floors", type: "int" },
  { key: "startDate", label: "Start date", type: "date" },
  { key: "targetCompletion", label: "Target completion", type: "date" },
  { key: "fundsAvailable", label: "Money secured (loan + own)", type: "money" },
];
export const BUDGET_ITEM_FIELDS: Field[] = [
  { key: "name", label: "Item", type: "text", required: true, placeholder: "e.g. Tiles, Septic tank, Lights, Shed" },
  { key: "approved", label: "Budget", type: "money", hint: "Leave blank for unplanned work and record what you spend under it" },
  { key: "revised", label: "Revised budget", type: "money", hint: "Only if the budget changed" },
];

// ----- Monthly commitments -----
export const COMMITMENT_CATEGORIES: [string, string][] = [
  ["eb_bill", "EB bill"], ["gas", "Gas"], ["water", "Water"], ["internet", "Internet"], ["mobile", "Mobile"], ["school_fee", "School / term fee"],
  ["insurance", "Insurance renewal"], ["rent", "Rent"], ["subscription", "Subscription"], ["tax", "Tax"], ["other", "Other"],
];
export const COMMITMENT_FREQUENCIES: [string, string][] = [["monthly", "Every month"], ["quarterly", "Every 3 months"], ["half_yearly", "Every 6 months"], ["yearly", "Every year"], ["once", "One time"]];
export const COMMITMENT_FIELDS: Field[] = [
  { key: "title", label: "What", type: "text", required: true, placeholder: "e.g. EB bill" },
  { key: "category", label: "Type", type: "select", defaultValue: "other", options: COMMITMENT_CATEGORIES },
  { key: "amount", label: "Usual amount", type: "money", required: true },
  { key: "frequency", label: "Repeats", type: "select", defaultValue: "monthly", options: COMMITMENT_FREQUENCIES },
  { key: "dueDay", label: "Due on day of month", type: "int", required: true, defaultValue: "1" },
  { key: "anchorMonth", label: "First due month", type: "month", placeholder: "2027-03", hint: "Needed for yearly, quarterly and one-time items. Blank for a monthly bill." },
  { key: "notes", label: "Notes", type: "multiline" },
  { key: "active", label: "Active", type: "switch", defaultValue: true },
];
export const PAY_FIELDS: Field[] = [{ key: "amount", label: "Amount paid", type: "money", required: true, hint: "Change it if this month's bill differed." }];

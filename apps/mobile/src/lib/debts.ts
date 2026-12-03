import type { Field } from "./forms";
import { paiseToInput } from "./format";

export const DEBT_CATEGORIES: [string, string][] = [
  ["HOME_LOAN", "Home loan"], ["LAND_LOAN", "Land loan"], ["PERSONAL_LOAN", "Personal loan"], ["PRIVATE_FINANCE", "Private finance"], ["GOLD_LOAN", "Gold loan"],
  ["VEHICLE_LOAN", "Vehicle loan"], ["CREDIT_CARD", "Credit card"], ["FAMILY_BORROWING", "Family borrowing"], ["INTEREST_ONLY", "Interest-only"], ["OTHER", "Other"],
];
export const REPAYMENT_KINDS: [string, string][] = [
  ["emi", "Regular EMI"], ["instalment", "Fixed instalments"], ["interest_only", "Interest only"], ["bullet", "Pay at the end"], ["staged", "Released in stages"],
];

export const DEBT_FIELDS: Field[] = [
  { key: "name", label: "Name", type: "text", required: true, placeholder: "e.g. Land loan" },
  { key: "category", label: "Type", type: "select", options: DEBT_CATEGORIES },
  { key: "repaymentKind", label: "How it is repaid", type: "select", options: REPAYMENT_KINDS },
  { key: "lender", label: "Lender", type: "text" },
  { key: "outstandingPrincipal", label: "Amount owed now", type: "money", required: true },
  { key: "originalPrincipal", label: "Original amount", type: "money" },
  { key: "annualRatePct", label: "Interest rate (% a year)", type: "number" },
  { key: "rateType", label: "Rate type", type: "select", options: [["FIXED", "Fixed"], ["FLOATING", "Floating"]] },
  { key: "emiAmount", label: "EMI / instalment", type: "money" },
  { key: "emiDueDay", label: "Due day of month", type: "int", hint: "1 to 31" },
  { key: "interestOnlyAmount", label: "Interest-only payment", type: "money" },
  { key: "othersPayMonthly", label: "Paid by family each month", type: "money" },
  { key: "tenureMonths", label: "Tenure (months)", type: "int" },
  { key: "maturityDate", label: "Ends on", type: "date" },
  { key: "accountNumber", label: "Loan account number", type: "text", keepWhenBlank: true, hint: "Stored encrypted. Leave blank to keep what is saved." },
  { key: "collateral", label: "Collateral", type: "text" },
  { key: "notes", label: "Notes", type: "multiline" },
];

export const PAYMENT_KINDS: [string, string][] = [["EMI", "EMI"], ["INTEREST_ONLY", "Interest only"], ["PREPAYMENT", "Prepayment"], ["MANUAL", "Other"]];
export const paymentFields = (usual: number | null, today: string): Field[] => [
  { key: "kind", label: "Type", type: "select", options: PAYMENT_KINDS },
  { key: "amount", label: "Amount", type: "money", required: true, defaultValue: paiseToInput(usual) },
  { key: "paidDate", label: "Paid on", type: "date", required: true, defaultValue: today },
  { key: "charges", label: "Charges (if any)", type: "money" },
  { key: "externalRef", label: "Bank reference (UTR)", type: "text" },
];

export interface Debt {
  id: string; name: string; category: string; lender: string | null; outstandingPrincipal: number; originalPrincipal: number | null;
  annualRatePct: number | null; rateType: string; emiAmount: number | null; emiDueDay: number | null; interestOnlyAmount: number | null;
  othersPayMonthly: number | null; repaymentKind: string; tenureMonths: number | null; maturityDate: string | null;
  accountNumberMasked: string | null; collateral: string | null; notes: string | null; closedAt: string | null;
}

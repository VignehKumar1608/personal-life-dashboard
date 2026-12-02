export const DOC_CATEGORIES: [string, string][] = [
  ["loan_agreement", "Loan agreement"], ["loan_statement", "Loan statement"], ["property", "Property"], ["construction_plan", "Construction plan"],
  ["insurance_policy", "Insurance policy"], ["insurance_receipt", "Insurance receipt"], ["medical_report", "Medical report"], ["prescription", "Prescription"],
  ["employment", "Employment"], ["salary_slip", "Salary slip"], ["tax", "Tax"], ["identity", "Identity"], ["warranty", "Warranty"], ["note", "Note"], ["other", "Other"],
];
export const DOC_LABEL = Object.fromEntries(DOC_CATEGORIES);
export const SENSITIVE_CATEGORIES = ["medical_report", "prescription", "identity"];

export interface DocVersion { version: number; fileName: string; mimeType: string; sizeBytes: number; sha256: string; uploadedAt: string }
export interface ImportantDate { id: string; label: string; date: string; remind: boolean }
export interface Doc {
  id: string; title: string; category: string; description: string | null; relatedPerson: string | null; tags: string[]; expiryDate: string | null;
  importantDates: ImportantDate[]; uploadedAt: string; contentMatch?: string | null; current: Omit<DocVersion, "sha256"> | null; versions: DocVersion[];
}
export interface DocDetail extends Doc {
  links: { id: string; entityType: string; entityId: string }[];
  extractions: { id: string; status: "DRAFT" | "REVIEWED"; createdAt: string; versionId: string }[];
}
export interface ReadingItem { id: string; kind: string; label: string; value: string; quote: string; state: "draft" | "accepted" | "rejected" }
export interface Reading { id: string; status: "DRAFT" | "REVIEWED"; createdAt: string; summary: string; items: ReadingItem[]; missing: string[] }

export const size = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

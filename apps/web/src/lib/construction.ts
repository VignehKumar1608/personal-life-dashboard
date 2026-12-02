export interface Totals { approved: number; budget: number; committed: number; paid: number; used: number; remaining: number; overrun: number }
export interface CategoryRow { id: string; name: string; approved: number; revised: number | null; budget: number; committed: number; paid: number; used: number; remaining: number; overrun: number; pctUsed: number | null }
export interface StageRow {
  id: string; name: string; status: "NOT_STARTED" | "IN_PROGRESS" | "DONE" | "BLOCKED"; completionPct: number;
  plannedStart: string | null; plannedEnd: string | null; projectedStart: string | null; projectedEnd: string | null;
  delayDays: number | null; delayed: boolean; waitingOn: string[]; contractorId: string | null; dependsOn: string[]; budget: number | null;
}
export interface ContractorRow {
  id: string; name: string; trade: string | null; phone: string | null; email: string | null; contractAmount: number | null; paid: number;
  committedUnpaid: number; pending: number; overpaid: boolean; warrantyUntil: string | null; workDone: string | null; workPending: string | null;
}
export interface MilestoneRow { id: string; name: string; amount: number; dueDate: string; status: string; contractorId: string | null; categoryId: string; stageId: string | null }
export interface Alert { kind: string; severity: "high" | "medium" | "info"; message: string; date?: string }
export interface ExpenseRow { id: string; date: string; amount: number; status: "COMMITTED" | "PAID"; categoryId: string; contractorId: string | null; stageId: string | null; invoiceNumber: string | null; paymentMethod: string | null; notes: string | null }

export interface Overview {
  project: { id: string; name: string; location: string | null; floors: number | null; fundsAvailable: number | null; startDate: string | null; targetCompletion: string | null };
  today: string; totals: Totals; categories: CategoryRow[];
  estimate: { estimatedFinalCost: number; remainingFundsRequired: number; fundsAvailable: number | null; fundingGap: number | null };
  schedule: { plannedCompletion: string | null; projectedCompletion: string | null; delayDays: number | null; targetCompletion: string | null };
  currentStage: StageRow | null; stages: StageRow[]; contractors: ContractorRow[]; milestones: MilestoneRow[];
  monthly: { month: string; paid: number; committed: number }[]; alerts: Alert[];
}

export const STAGE_LABELS: Record<StageRow["status"], string> = { NOT_STARTED: "Not started", IN_PROGRESS: "In progress", DONE: "Done", BLOCKED: "Blocked" };

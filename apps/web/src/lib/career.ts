export const STAGES: [string, string][] = [
  ["WISHLIST", "Wishlist"], ["APPLIED", "Applied"], ["INTERVIEWING", "Interviewing"], ["OFFER", "Offer"], ["ACCEPTED", "Accepted"], ["REJECTED", "Rejected"], ["WITHDRAWN", "Withdrawn"],
];
export const stageLabel = (s: string) => STAGES.find(([k]) => k === s)?.[1] ?? s;
export const LEVELS = ["Beginner", "Basic", "Working", "Strong", "Expert"];

export interface Goal { id: string; title: string; targetDate: string | null; status: string; notes: string | null }
export interface Skill { id: string; name: string; level: number; targetLevel: number | null; gap: number; notes: string | null }
export interface Cert { id: string; name: string; issuer: string | null; issuedOn: string | null; expiresOn: string | null; expired: boolean; expiringSoon: boolean }
export interface JobApp { id: string; company: string; role: string; stage: string; appliedOn: string | null; nextStepOn: string | null; nextStep: string | null; notes: string | null; open: boolean; overdue: boolean }
export interface CareerSummary {
  activeApplications: number; activeGoals: number;
  nextSteps: { id: string; company: string; nextStep: string | null; date: string }[];
  certificationsExpiring: { id: string; name: string; expiresOn: string; expired: boolean }[];
}

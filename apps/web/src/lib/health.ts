export const METRIC_KINDS: { kind: string; label: string; unit: string; fields: string[] }[] = [
  { kind: "weight", label: "Weight", unit: "kg", fields: ["Weight"] },
  { kind: "blood_pressure", label: "Blood pressure", unit: "mmHg", fields: ["Top (systolic)", "Bottom (diastolic)"] },
  { kind: "blood_sugar", label: "Blood sugar", unit: "mg/dL", fields: ["Value"] },
  { kind: "heart_rate", label: "Heart rate", unit: "bpm", fields: ["Beats a minute"] },
  { kind: "other", label: "Other", unit: "", fields: ["Value"] },
];
export const metricLabel = (k: string) => METRIC_KINDS.find((m) => m.kind === k)?.label ?? k;
export const showValues = (values: number[]) => values.join("/");

export interface Metric { id: string; kind: string; unit: string; measuredOn: string; values: number[]; note: string | null }
export interface Trend {
  kind: string; unit: string; count: number; latest: { measuredOn: string; values: number[] } | null;
  change: number[] | null; avg30: number[] | null;
}
export interface Appointment { id: string; title: string; doctor: string | null; date: string; time: string | null; status: string; remind: boolean; notes: string | null; overdue: boolean }
export interface Medication { id: string; name: string; dosage: string | null; notes: string | null; startDate: string | null; endDate: string | null; refillDate: string | null; active: boolean; refillSoon: boolean }
export interface HealthSummary { upcomingAppointments: { id: string; title: string; date: string; time: string | null }[]; refillsSoon: { id: string; name: string; refillDate: string }[] }

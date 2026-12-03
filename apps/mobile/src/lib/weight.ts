/** Weight-loss journey maths, kept apart from the screen so it can be tested. */

export interface WeightGoal { startKg: number; targetKg: number; startedOn: string; targetDate?: string | null }
export interface WeightReading { measuredOn: string; kg: number }

export interface Journey {
  startKg: number;
  targetKg: number;
  currentKg: number;
  lostKg: number;
  remainingKg: number;
  /** 0 to 100, how far from start to target. */
  pct: number;
  /** Average kg lost per week over the last 28 days (negative if gaining). null when there is too little data. */
  perWeek: number | null;
  /** Projected date the target is reached at the recent pace, or null. */
  etaYmd: string | null;
  /** True when a target date is set and the recent pace would reach the target by then. */
  onTrack: boolean | null;
  reached: boolean;
  series: { label: string; value: number }[];
}

const DAY = 86_400_000;
const ms = (ymd: string) => Date.parse(`${ymd}T00:00:00Z`);
const toYmd = (t: number) => new Date(t).toISOString().slice(0, 10);

export function weightJourney(goal: WeightGoal, readings: WeightReading[], today: string): Journey {
  const sorted = [...readings].sort((a, b) => a.measuredOn.localeCompare(b.measuredOn));
  const latest = sorted[sorted.length - 1];
  const currentKg = latest ? latest.kg : goal.startKg;
  const total = goal.startKg - goal.targetKg;
  const lostKg = goal.startKg - currentKg;
  const pct = total > 0 ? Math.max(0, Math.min(100, (lostKg / total) * 100)) : 0;
  const remainingKg = Math.max(0, currentKg - goal.targetKg);
  const reached = currentKg <= goal.targetKg;

  // Pace from the oldest reading inside the last 28 days to the newest one.
  const from = ms(today) - 28 * DAY;
  const recent = sorted.filter((r) => ms(r.measuredOn) >= from);
  let perWeek: number | null = null;
  if (recent.length >= 2) {
    const a = recent[0]!, b = recent[recent.length - 1]!;
    const days = (ms(b.measuredOn) - ms(a.measuredOn)) / DAY;
    if (days >= 7) perWeek = ((a.kg - b.kg) / days) * 7;
  }
  perWeek = perWeek === null ? null : Math.round(perWeek * 100) / 100;

  let etaYmd: string | null = null;
  if (!reached && perWeek !== null && perWeek > 0) etaYmd = toYmd(ms(today) + Math.ceil((remainingKg / perWeek) * 7) * DAY);
  const onTrack = goal.targetDate ? (reached ? true : etaYmd !== null ? etaYmd <= goal.targetDate : false) : null;

  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const series = sorted.slice(-24).map((r) => ({ label: `${Number(r.measuredOn.slice(8, 10))} ${MONTHS[Number(r.measuredOn.slice(5, 7)) - 1]}`, value: r.kg }));
  return { startKg: goal.startKg, targetKg: goal.targetKg, currentKg, lostKg: Math.round(lostKg * 10) / 10, remainingKg: Math.round(remainingKg * 10) / 10, pct, perWeek, etaYmd, onTrack, reached, series };
}

/** Reads the goal back from the owner's settings, or null if none or malformed. */
export function readGoal(settings: unknown): WeightGoal | null {
  const g = (settings as { weightGoal?: Partial<WeightGoal> } | null | undefined)?.weightGoal;
  if (!g || typeof g.startKg !== "number" || typeof g.targetKg !== "number" || typeof g.startedOn !== "string") return null;
  return { startKg: g.startKg, targetKg: g.targetKg, startedOn: g.startedOn, targetDate: g.targetDate ?? null };
}

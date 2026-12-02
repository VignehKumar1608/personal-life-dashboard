import type { Debt, InsurancePolicy, Reminder } from "@prisma/client";
import type { Ctx } from "./app.js";
import { addDays, dateInMonth, fromDate, toDate, todayIn, zonedTimeToUtc } from "./lib/dates.js";

/**
 * One shared reminder system. Records (debts, policies, ...) own reminders through
 * sourceType/sourceId; every change to the record re-syncs them. Occurrences are materialised
 * a window ahead so the backend scheduler can send them even when no app is open.
 */
export const HORIZON_DAYS = 120;

type Freq = "DAILY" | "WEEKLY" | "MONTHLY" | "YEARLY";
export interface Rule { freq: Freq; interval: number; byMonthDay?: number }

export function parseRule(rrule: string): Rule {
  const parts = Object.fromEntries(rrule.split(";").map((kv) => kv.split("=") as [string, string]));
  const freq = parts.FREQ as Freq;
  if (!["DAILY", "WEEKLY", "MONTHLY", "YEARLY"].includes(freq)) throw new RangeError(`Unsupported FREQ in ${rrule}`);
  const interval = parts.INTERVAL ? Number(parts.INTERVAL) : 1;
  const byMonthDay = parts.BYMONTHDAY ? Number(parts.BYMONTHDAY) : undefined;
  if (!Number.isInteger(interval) || interval < 1) throw new RangeError("INTERVAL must be a positive integer");
  return { freq, interval, byMonthDay };
}

/** Due dates of a reminder between from and to (inclusive), as YYYY-MM-DD. */
export function dueDatesBetween(anchor: string, rrule: string | null, from: string, to: string): string[] {
  if (!rrule) return anchor >= from && anchor <= to ? [anchor] : [];
  const r = parseRule(rrule);
  const out: string[] = [];
  const day = r.byMonthDay ?? Number(anchor.slice(8, 10));
  for (let i = 0; i < 5000; i++) {
    let d: string;
    if (r.freq === "DAILY") d = addDays(anchor, i * r.interval);
    else if (r.freq === "WEEKLY") d = addDays(anchor, i * 7 * r.interval);
    else {
      const months = (r.freq === "MONTHLY" ? 1 : 12) * r.interval * i;
      const y = Number(anchor.slice(0, 4));
      const m = Number(anchor.slice(5, 7)) - 1 + months;
      const ym = `${y + Math.floor(m / 12)}-${String((m % 12) + 1).padStart(2, "0")}`;
      d = dateInMonth(ym, day);
    }
    if (d > to) break;
    if (d >= from) out.push(d);
  }
  return out;
}

/**
 * Re-create pending occurrences for a reminder. Sent and acted-on ones are history and kept.
 * Recurring reminders are materialised HORIZON_DAYS ahead (a daily job rolls the window);
 * one-time reminders are materialised in full. For a due date that is today or later whose
 * notification times have all passed (e.g. created on the due day), the latest one is kept
 * so it still shows as upcoming and is sent once.
 */
export async function materialize(ctx: Ctx, reminder: Reminder) {
  const nowDate = ctx.now();
  const today = todayIn(reminder.timezone, nowDate);
  await ctx.prisma.reminderOccurrence.deleteMany({ where: { reminderId: reminder.id, status: "SCHEDULED", dueDate: { gte: toDate(today) } } });
  if (!reminder.active) return;
  const maxBefore = Math.max(0, ...reminder.offsetsDays);
  const minOffset = Math.min(0, ...reminder.offsetsDays);
  const anchor = fromDate(reminder.dueAt)!;
  const to = reminder.rrule ? addDays(today, HORIZON_DAYS + maxBefore) : "9999-12-31";
  // Look back far enough that an "after the date" offset for a recent due date is still created.
  const dues = dueDatesBetween(anchor, reminder.rrule, addDays(today, minOffset), to);
  const rows: { reminderId: string; dueDate: Date; fireAt: Date }[] = [];
  for (const due of dues) {
    const all = reminder.offsetsDays
      .map((off) => ({ reminderId: reminder.id, dueDate: toDate(due), fireAt: zonedTimeToUtc(addDays(due, -off), reminder.fireTime, reminder.timezone) }))
      .sort((a, b) => a.fireAt.getTime() - b.fireAt.getTime());
    const future = all.filter((r) => r.fireAt >= nowDate);
    const latestPast = all.filter((r) => r.fireAt < nowDate).at(-1);
    if (latestPast && due >= today) rows.push(latestPast);
    rows.push(...future);
  }
  if (rows.length) await ctx.prisma.reminderOccurrence.createMany({ data: rows, skipDuplicates: true });
}

export async function upsertSourced(
  ctx: Ctx,
  sourceType: string,
  sourceId: string,
  spec: { title: string; category: string; dueAt: string; rrule: string | null; offsetsDays: number[]; priority: number } | null,
) {
  const existing = await ctx.prisma.reminder.findFirst({ where: { sourceType, sourceId } });
  if (!spec) {
    if (existing) {
      const r = await ctx.prisma.reminder.update({ where: { id: existing.id }, data: { active: false } });
      await materialize(ctx, r);
    }
    return null;
  }
  const data = { ...spec, dueAt: toDate(spec.dueAt), active: true, timezone: ctx.env.TIMEZONE };
  const r = existing
    ? await ctx.prisma.reminder.update({ where: { id: existing.id }, data })
    : await ctx.prisma.reminder.create({ data: { ...data, sourceType, sourceId } });
  await materialize(ctx, r);
  return r;
}

/** EMI reminder: 3 days before and on the due day, every month. */
export async function syncDebtReminders(ctx: Ctx, d: Debt) {
  const live = !d.deletedAt && !d.closedAt && d.emiDueDay && (d.emiAmount || d.interestOnlyAmount);
  const today = todayIn(ctx.env.TIMEZONE, ctx.now());
  return upsertSourced(ctx, "debt", d.id, live ? {
    title: `${d.name} payment due`,
    category: d.category === "CREDIT_CARD" ? "card_payment" : "loan_payment",
    dueAt: dateInMonth(today.slice(0, 7), d.emiDueDay!),
    rrule: `FREQ=MONTHLY;BYMONTHDAY=${d.emiDueDay}`,
    offsetsDays: [3, 0],
    priority: 1,
  } : null);
}

/** Renewal reminders on the policy's own offsets (default 90, 30, 7, 1, 0 days before and 3 after). */
export async function syncPolicyReminders(ctx: Ctx, p: InsurancePolicy) {
  const due = p.renewalDate ?? p.expiryDate;
  return upsertSourced(ctx, "policy", p.id, !p.deletedAt && due ? {
    title: `${p.name} renewal`,
    category: "insurance_renewal",
    dueAt: fromDate(due)!,
    rrule: null,
    offsetsDays: p.reminderOffsets.length ? p.reminderOffsets : [0],
    priority: 1,
  } : null);
}

/** Construction payment: 7 days before, the day before, and on the due date. Stops once paid. */
export async function syncMilestoneReminder(ctx: Ctx, m: { id: string; name: string; dueDate: Date; status: string; deletedAt: Date | null }) {
  const live = !m.deletedAt && m.status !== "PAID";
  return upsertSourced(ctx, "milestone", m.id, live ? {
    title: `Construction payment: ${m.name}`, category: "construction", dueAt: fromDate(m.dueDate)!, rrule: null, offsetsDays: [7, 1, 0], priority: 1,
  } : null);
}

/** Warranty end: a month before and on the day, so the work can be inspected while the contractor is still liable. */
export async function syncWarrantyReminder(ctx: Ctx, c: { id: string; name: string; warrantyUntil: Date | null; deletedAt: Date | null }) {
  return upsertSourced(ctx, "warranty", c.id, !c.deletedAt && c.warrantyUntil ? {
    title: `${c.name} warranty ends`, category: "construction", dueAt: fromDate(c.warrantyUntil)!, rrule: null, offsetsDays: [30, 0], priority: 2,
  } : null);
}

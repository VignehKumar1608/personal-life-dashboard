import type { Ctx } from "./app.js";
import type { Notifier, PushPayload } from "./notify.js";
import { materialize } from "./reminders.js";
import { fromDate, todayIn } from "./lib/dates.js";

export const MAX_ATTEMPTS = 5;
const BATCH = 50;

export interface TickResult { claimed: number; delivered: number; retried: number; coalesced: number; devicesRevoked: number; rolled: number }

const CATEGORY_URL: Record<string, string> = { loan_payment: "/debts", card_payment: "/debts", insurance_renewal: "/insurance" };

function describe(title: string, dueDate: string, today: string): { body: string } {
  if (dueDate === today) return { body: "Due today" };
  const days = Math.round((new Date(`${dueDate}T00:00:00Z`).getTime() - new Date(`${today}T00:00:00Z`).getTime()) / 86_400_000);
  return { body: days > 0 ? `Due in ${days} day${days === 1 ? "" : "s"} (${dueDate})` : `${-days} day${days === -1 ? "" : "s"} overdue (${dueDate})` };
}

/**
 * One scheduler pass. Safe to run often and from more than one process:
 * each occurrence is claimed with a conditional update before anything is sent.
 *
 * - Several notifications for the same due date that are all due now (e.g. the server was off)
 *   are sent as one, the most recent.
 * - If every device fails for a non-permanent reason the occurrence goes back to SCHEDULED and
 *   is retried next pass, up to MAX_ATTEMPTS.
 * - Devices the browser reports as gone (404/410) are revoked.
 * - Reminders that repeat are topped up so the next months are always scheduled.
 */
export async function runScheduler(ctx: Ctx, notifier: Notifier): Promise<TickResult> {
  const now = ctx.now();
  const result: TickResult = { claimed: 0, delivered: 0, retried: 0, coalesced: 0, devicesRevoked: 0, rolled: 0 };

  const due = await ctx.prisma.reminderOccurrence.findMany({
    where: { status: { in: ["SCHEDULED", "SNOOZED"] }, fireAt: { lte: now }, reminder: { active: true } },
    include: { reminder: true },
    orderBy: { fireAt: "desc" },
    take: BATCH,
  });

  // Newest first, so the first one seen for a (reminder, due date) is the one to send.
  const seen = new Set<string>();
  for (const occ of due) {
    const key = `${occ.reminderId}:${occ.dueDate.toISOString()}`;
    const claim = await ctx.prisma.reminderOccurrence.updateMany({
      where: { id: occ.id, status: { in: ["SCHEDULED", "SNOOZED"] } },
      data: { status: "SENT", sentAt: now },
    });
    if (claim.count === 0) continue; // another run took it
    result.claimed++;
    if (seen.has(key)) {
      result.coalesced++;
      continue;
    }
    seen.add(key);

    const devices = notifier.enabled
      ? await ctx.prisma.device.findMany({ where: { revokedAt: null, platform: "web" } })
      : [];
    if (devices.length === 0) {
      result.delivered++; // nothing to push to: it is shown in the app
      continue;
    }

    const today = todayIn(occ.reminder.timezone, now);
    const dueDate = fromDate(occ.dueDate)!;
    const payload: PushPayload = {
      title: occ.reminder.title,
      body: describe(occ.reminder.title, dueDate, today).body,
      url: CATEGORY_URL[occ.reminder.category] ?? "/reminders",
      tag: `${occ.reminderId}:${dueDate}`,
    };
    let anyOk = false;
    for (const device of devices) {
      const r = await notifier.send(device, payload);
      if (r.ok) {
        anyOk = true;
      } else if (r.gone) {
        await ctx.prisma.device.update({ where: { id: device.id }, data: { revokedAt: now } });
        result.devicesRevoked++;
      }
    }
    if (anyOk) {
      result.delivered++;
    } else if (occ.attempts + 1 < MAX_ATTEMPTS && devices.length > result.devicesRevoked) {
      // Try again next pass.
      await ctx.prisma.reminderOccurrence.update({ where: { id: occ.id }, data: { status: occ.status, sentAt: null, attempts: { increment: 1 } } });
      result.retried++;
    } else {
      await ctx.prisma.reminderOccurrence.update({ where: { id: occ.id }, data: { attempts: { increment: 1 } } });
    }
  }

  // Top up recurring reminders so the schedule never runs dry.
  const recurring = await ctx.prisma.reminder.findMany({ where: { active: true, rrule: { not: null } } });
  for (const r of recurring) {
    const last = await ctx.prisma.reminderOccurrence.findFirst({ where: { reminderId: r.id, status: "SCHEDULED" }, orderBy: { fireAt: "desc" } });
    const horizon = new Date(now.getTime() + 60 * 86_400_000);
    if (!last || last.fireAt < horizon) {
      await materialize(ctx, r);
      result.rolled++;
    }
  }
  return result;
}

export function startScheduler(ctx: Ctx, notifier: Notifier, intervalSeconds: number): () => void {
  if (intervalSeconds <= 0) return () => undefined;
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const r = await runScheduler(ctx, notifier);
      if (r.claimed || r.retried) console.log("scheduler", JSON.stringify(r));
    } catch (e) {
      console.error("scheduler failed", e);
    } finally {
      running = false;
    }
  };
  void tick();
  const timer = setInterval(tick, intervalSeconds * 1000);
  return () => clearInterval(timer);
}

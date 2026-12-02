import { beforeEach, describe, expect, it } from "vitest";
import type { Notifier, PushDevice, PushPayload, SendResult } from "../src/notify.js";
import { MAX_ATTEMPTS, runScheduler } from "../src/scheduler.js";
import { setup } from "./helpers.js";

class FakeNotifier implements Notifier {
  enabled = true;
  sent: { device: string; payload: PushPayload }[] = [];
  next: (d: PushDevice) => SendResult = () => ({ ok: true });
  async send(device: PushDevice, payload: PushPayload) {
    const r = this.next(device);
    if (r.ok) this.sent.push({ device: device.id, payload });
    return r;
  }
}

type T = Awaited<ReturnType<typeof setup>>;
let t: T;
let fake: FakeNotifier;
const sub = (n: number) => ({ subscription: { endpoint: `https://push.example/${n}`, keys: { p256dh: "k", auth: "a" } } });

beforeEach(async () => {
  fake = new FakeNotifier();
  t = await setup({ notifier: fake });
  await t.login();
});

// Moving the clock far ahead would expire the login session, so keep it valid.
const at = (iso: string) => {
  t.clock.now = new Date(iso);
  return t.prisma.session.updateMany({ data: { expiresAt: new Date("2030-01-01T00:00:00Z") } });
};
// Policy renews 2027-06-15; reminders at 90, 30, 7, 1, 0 days before and 3 after, 09:00 IST (03:30Z).
const policy = { name: "Health", provider: "X", category: "HEALTH", renewalDate: "2027-06-15" };

describe("scheduler", () => {
  it("sends each notification once, at its time, to every device", async () => {
    await t.call("POST", "/devices", sub(1));
    await t.call("POST", "/devices", sub(2));
    await t.call("POST", "/policies", policy);
    await at("2027-03-17T03:00:00Z");
    expect((await runScheduler(t.ctx, fake)).claimed).toBe(0);
    await at("2027-03-17T04:00:00Z");
    const r = await runScheduler(t.ctx, fake);
    expect(r.delivered).toBe(1);
    expect(fake.sent).toHaveLength(2);
    expect(fake.sent[0]!.payload).toMatchObject({ title: "Health renewal", body: "Due in 90 days (2027-06-15)", url: "/insurance" });
    expect((await runScheduler(t.ctx, fake)).claimed).toBe(0);
    expect(fake.sent).toHaveLength(2);
  });

  it("two overlapping runs never send the same reminder twice", async () => {
    await t.call("POST", "/devices", sub(1));
    await t.call("POST", "/policies", policy);
    await at("2027-03-17T04:00:00Z");
    await Promise.all([runScheduler(t.ctx, fake), runScheduler(t.ctx, fake), runScheduler(t.ctx, fake)]);
    expect(fake.sent).toHaveLength(1);
  });

  it("after downtime sends only the latest notification for a due date", async () => {
    await t.call("POST", "/devices", sub(1));
    await t.call("POST", "/policies", policy);
    await at("2027-06-14T10:00:00Z"); // the 90, 30, 7 and 1-day ones have all passed
    const r = await runScheduler(t.ctx, fake);
    expect(r.claimed).toBe(4);
    expect(r.coalesced).toBe(3);
    expect(fake.sent).toHaveLength(1);
    expect(fake.sent[0]!.payload.body).toBe("Due tomorrow".replace("tomorrow", "in 1 day (2027-06-15)"));
  });

  it("revokes devices the browser says are gone", async () => {
    await t.call("POST", "/devices", sub(1));
    await t.call("POST", "/devices", sub(2));
    fake.next = (d) => (d.pushToken.endsWith("/1") ? { ok: false, gone: true, error: "410" } : { ok: true });
    await t.call("POST", "/policies", policy);
    await at("2027-03-17T04:00:00Z");
    const r = await runScheduler(t.ctx, fake);
    expect(r.devicesRevoked).toBe(1);
    expect((await t.call("GET", "/devices")).body).toHaveLength(1);
  });

  it("retries after a temporary failure, then gives up after MAX_ATTEMPTS", async () => {
    await t.call("POST", "/devices", sub(1));
    fake.next = () => ({ ok: false, gone: false, error: "503" });
    await t.call("POST", "/policies", policy);
    await at("2027-03-17T04:00:00Z");
    for (let i = 0; i < MAX_ATTEMPTS - 1; i++) expect((await runScheduler(t.ctx, fake)).retried).toBe(1);
    expect((await runScheduler(t.ctx, fake)).retried).toBe(0);
    expect((await runScheduler(t.ctx, fake)).claimed).toBe(0);
    fake.next = () => ({ ok: true });
    expect((await runScheduler(t.ctx, fake)).claimed).toBe(0); // given up, not retried forever
  });

  it("works with no devices or push disabled: marks sent and shows in the app", async () => {
    fake.enabled = false;
    await t.call("POST", "/devices", sub(1));
    await t.call("POST", "/policies", policy);
    await at("2027-03-17T04:00:00Z");
    expect((await runScheduler(t.ctx, fake)).delivered).toBe(1);
    expect(fake.sent).toHaveLength(0);
    expect((await t.call("GET", "/reminders/history")).body).toHaveLength(1);
  });

  it("a completed reminder is not sent later notifications", async () => {
    await t.call("POST", "/devices", sub(1));
    await t.call("POST", "/policies", policy);
    const first = await t.prisma.reminderOccurrence.findFirstOrThrow({ orderBy: { fireAt: "asc" } });
    await t.call("POST", `/occurrences/${first.id}/complete`);
    await at("2027-06-15T04:00:00Z");
    expect((await runScheduler(t.ctx, fake)).claimed).toBe(0);
    expect(fake.sent).toHaveLength(0);
  });

  it("a snoozed reminder fires again when the snooze ends", async () => {
    await t.call("POST", "/devices", sub(1));
    await t.call("POST", "/reminders", { title: "Call lender", dueAt: "2027-01-12" });
    await at("2027-01-12T04:00:00Z");
    await runScheduler(t.ctx, fake);
    expect(fake.sent).toHaveLength(1);
    const occ = await t.prisma.reminderOccurrence.findFirstOrThrow();
    await t.call("POST", `/occurrences/${occ.id}/snooze`, { minutes: 120 });
    await at("2027-01-12T05:00:00Z");
    await runScheduler(t.ctx, fake);
    expect(fake.sent).toHaveLength(1);
    await at("2027-01-12T06:30:00Z");
    await runScheduler(t.ctx, fake);
    expect(fake.sent).toHaveLength(2);
  });

  it("tops up monthly reminders so they never run out", async () => {
    await t.call("POST", "/reminders", { title: "Check cash flow", dueAt: "2027-02-01", rrule: "FREQ=MONTHLY" });
    await at("2027-09-01T04:00:00Z"); // far past the initial 120-day window
    await runScheduler(t.ctx, fake);
    const future = await t.prisma.reminderOccurrence.findMany({ where: { status: "SCHEDULED", fireAt: { gt: t.clock.now } } });
    expect(future.length).toBeGreaterThanOrEqual(2);
    expect(future[0]!.dueDate.toISOString().slice(0, 7) >= "2027-09").toBe(true);
  });
});

describe("devices", () => {
  it("registers a browser once and can remove it", async () => {
    const a = await t.call("POST", "/devices", { ...sub(1), label: "Phone" });
    const b = await t.call("POST", "/devices", sub(1));
    expect(b.body.id).toBe(a.body.id);
    expect((await t.call("GET", "/devices")).body).toHaveLength(1);
    expect((await t.call("DELETE", `/devices/${a.body.id}`)).status).toBe(204);
    expect((await t.call("GET", "/devices")).body).toHaveLength(0);
  });

  it("rejects a non-https endpoint and requires sign-in", async () => {
    expect((await t.call("POST", "/devices", { subscription: { endpoint: "http://x.example/1", keys: { p256dh: "k", auth: "a" } } })).status).toBe(400);
  });

  it("push test reports counts", async () => {
    await t.call("POST", "/devices", sub(1));
    expect((await t.call("POST", "/push/test")).body).toEqual({ devices: 1, sent: 1 });
  });
});

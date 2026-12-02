import { beforeEach, describe, expect, it } from "vitest";
import { setup } from "./helpers.js";

type T = Awaited<ReturnType<typeof setup>>;
let t: T;
beforeEach(async () => {
  t = await setup();
  await t.login();
});

const health = {
  name: "Family floater", provider: "Sample Insurer", category: "HEALTH", policyNumber: "POL-99887766",
  nominee: "Spouse, 9999999999", insuredMembers: ["Self", "Spouse"], coverAmount: 50_000_000, premiumAmount: 1_730_000,
  premiumFrequency: "yearly", renewalDate: "2027-06-15",
};

describe("insurance", () => {
  it("encrypts policy number and nominee, masks them in lists", async () => {
    const r = await t.call("POST", "/policies", health);
    expect(r.status).toBe(201);
    expect(r.body.policyNumberMasked).toBe("••••7766");
    expect(r.body.hasNominee).toBe(true);
    expect(r.body.coverageNote).toMatch(/not a guarantee/);
    expect(JSON.stringify((await t.call("GET", "/policies")).body)).not.toMatch(/99887766|9999999999/);
    const s = await t.call("GET", `/policies/${r.body.id}/sensitive`);
    expect(s.body).toEqual({ policyNumber: "POL-99887766", nominee: "Spouse, 9999999999" });
  });

  it("schedules renewal reminders at 90, 30, 7, 1, 0 days before and 3 days after", async () => {
    await t.call("POST", "/policies", health);
    const occ = await t.prisma.reminderOccurrence.findMany({ orderBy: { fireAt: "asc" } });
    expect(occ.map((o) => o.fireAt.toISOString().slice(0, 10))).toEqual([
      "2027-03-17", "2027-05-16", "2027-06-08", "2027-06-14", "2027-06-15", "2027-06-18",
    ]);
  });

  it("uses a custom reminder schedule per policy", async () => {
    await t.call("POST", "/policies", { ...health, reminderOffsets: [15, 2] });
    const occ = await t.prisma.reminderOccurrence.findMany({ orderBy: { fireAt: "asc" } });
    expect(occ.map((o) => o.fireAt.toISOString().slice(0, 10))).toEqual(["2027-05-31", "2027-06-13"]);
  });

  it("paying the premium moves to the next renewal and replaces the reminders", async () => {
    const { body: p } = await t.call("POST", "/policies", health);
    await t.call("POST", `/policies/${p.id}/premiums`, { dueDate: "2027-06-15", paidDate: "2027-06-01", amount: 1_730_000, nextRenewalDate: "2028-06-15" });
    const dates = (await t.prisma.reminderOccurrence.findMany({ where: { status: "SCHEDULED" } })).map((o) => o.dueDate.toISOString().slice(0, 10));
    expect(new Set(dates)).toEqual(new Set(["2028-06-15"]));
  });
});

describe("reminders", () => {
  it("creates a custom monthly reminder and lists it as upcoming", async () => {
    const r = await t.call("POST", "/reminders", { title: "Check cash flow", dueAt: "2027-02-01", rrule: "FREQ=MONTHLY" });
    expect(r.status).toBe(201);
    const up = await t.call("GET", "/reminders/upcoming?days=60");
    expect(up.body.map((o: { dueDate: string }) => o.dueDate.slice(0, 10))).toEqual(["2027-02-01", "2027-03-01"]);
  });

  it("rejects unsupported repeat rules", async () => {
    expect((await t.call("POST", "/reminders", { title: "x", dueAt: "2027-02-01", rrule: "FREQ=HOURLY" })).status).toBe(400);
  });

  it("completing one notification settles every notification for that due date", async () => {
    await t.call("POST", "/policies", health);
    const first = await t.prisma.reminderOccurrence.findFirstOrThrow({ orderBy: { fireAt: "asc" } });
    await t.call("POST", `/occurrences/${first.id}/complete`);
    expect(await t.prisma.reminderOccurrence.count({ where: { status: "SCHEDULED" } })).toBe(0);
    expect((await t.call("GET", "/reminders/history")).body).toHaveLength(6);
  });

  it("snoozes a notification", async () => {
    await t.call("POST", "/reminders", { title: "Call lender", dueAt: "2027-01-12" });
    const occ = await t.prisma.reminderOccurrence.findFirstOrThrow();
    const r = await t.call("POST", `/occurrences/${occ.id}/snooze`, { minutes: 60 });
    expect(r.body.status).toBe("SNOOZED");
  });

  it("does not let record-owned reminders be edited directly", async () => {
    await t.call("POST", "/policies", health);
    const rem = await t.prisma.reminder.findFirstOrThrow();
    expect((await t.call("PATCH", `/reminders/${rem.id}`, { title: "x" })).status).toBe(409);
  });
});

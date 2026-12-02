import { describe, expect, it } from "vitest";
import { setup } from "./helpers.js";

// Test clock: 2027-01-10.
const ready = async () => {
  const t = await setup();
  await t.login();
  return t;
};

describe("health readings", () => {
  it("stores readings encrypted and returns them decrypted", async () => {
    const t = await ready();
    const r = (await t.call("POST", "/health/metrics", { kind: "blood_pressure", values: [128, 84], measuredOn: "2027-01-09", note: "after walk" })).body;
    expect(r).toMatchObject({ kind: "blood_pressure", unit: "mmHg", values: [128, 84], note: "after walk" });
    const raw = await t.prisma.healthMetric.findFirstOrThrow();
    expect(raw.bodyEnc.toString("utf8")).not.toContain("128");
    expect(raw.bodyEnc.toString("utf8")).not.toContain("after walk");
    expect((await t.call("GET", "/health/metrics?kind=blood_pressure")).body).toHaveLength(1);
  });

  it("rejects the wrong number of values", async () => {
    const t = await ready();
    expect((await t.call("POST", "/health/metrics", { kind: "blood_pressure", values: [120], measuredOn: "2027-01-09" })).status).toBe(400);
    expect((await t.call("POST", "/health/metrics", { kind: "weight", values: [70, 80], measuredOn: "2027-01-09" })).status).toBe(400);
  });

  it("shows the latest reading, the change since the previous one and a 30-day average", async () => {
    const t = await ready();
    for (const [d, w] of [["2026-10-01", 80], ["2026-12-20", 75], ["2027-01-02", 74], ["2027-01-09", 73]] as const) {
      await t.call("POST", "/health/metrics", { kind: "weight", values: [w], measuredOn: d });
    }
    const [w] = (await t.call("GET", "/health/trends")).body;
    expect(w).toMatchObject({ kind: "weight", unit: "kg", count: 4, change: [-1], avg30: [74] });
    expect(w.latest).toMatchObject({ measuredOn: "2027-01-09", values: [73] });
  });

  it("deletes a reading", async () => {
    const t = await ready();
    const r = (await t.call("POST", "/health/metrics", { kind: "weight", values: [70], measuredOn: "2027-01-09" })).body;
    expect((await t.call("DELETE", `/health/metrics/${r.id}`)).status).toBe(204);
    expect((await t.call("GET", "/health/metrics")).body).toHaveLength(0);
  });
});

describe("appointments", () => {
  it("creates a reminder without private details, and stops it when done", async () => {
    const t = await ready();
    const a = (await t.call("POST", "/health/appointments", { title: "Dental check", doctor: "Dr Rao", date: "2027-01-20", time: "11:30", notes: "bring X-rays" })).body;
    expect(a).toMatchObject({ title: "Dental check", doctor: "Dr Rao", notes: "bring X-rays", status: "SCHEDULED" });
    const rem = await t.prisma.reminder.findFirstOrThrow({ where: { sourceType: "health_appointment", sourceId: a.id } });
    expect(rem).toMatchObject({ active: true, category: "health", title: "Appointment: Dental check" });
    expect(JSON.stringify(rem)).not.toContain("Rao");
    expect((await t.prisma.healthAppointment.findFirstOrThrow()).notesEnc?.toString("utf8")).not.toContain("X-rays");

    await t.call("PATCH", `/health/appointments/${a.id}`, { status: "DONE" });
    expect((await t.prisma.reminder.findFirstOrThrow({ where: { sourceId: a.id } })).active).toBe(false);
    expect((await t.call("GET", "/health/appointments")).body).toHaveLength(0);
    expect((await t.call("GET", "/health/appointments?status=past")).body).toHaveLength(1);
  });

  it("follows a changed date and a deleted appointment", async () => {
    const t = await ready();
    const a = (await t.call("POST", "/health/appointments", { title: "Eye test", date: "2027-01-20" })).body;
    await t.call("PATCH", `/health/appointments/${a.id}`, { date: "2027-02-01" });
    expect((await t.prisma.reminder.findFirstOrThrow({ where: { sourceId: a.id } })).dueAt.toISOString().slice(0, 10)).toBe("2027-02-01");
    await t.call("DELETE", `/health/appointments/${a.id}`);
    expect((await t.prisma.reminder.findFirstOrThrow({ where: { sourceId: a.id } })).active).toBe(false);
    expect((await t.call("PATCH", `/health/appointments/${a.id}`, { title: "x" })).status).toBe(404);
  });

  it("flags a missed appointment as overdue", async () => {
    const t = await ready();
    await t.call("POST", "/health/appointments", { title: "Old", date: "2027-01-05" });
    expect((await t.call("GET", "/health/appointments")).body[0].overdue).toBe(true);
  });
});

describe("medications", () => {
  it("encrypts the dose, reminds about the refill and flags it when close", async () => {
    const t = await ready();
    const m = (await t.call("POST", "/health/medications", { name: "Vitamin D", dosage: "60000 IU weekly", refillDate: "2027-01-15" })).body;
    expect(m).toMatchObject({ name: "Vitamin D", dosage: "60000 IU weekly", active: true, refillSoon: true });
    expect((await t.prisma.medication.findFirstOrThrow()).dosageEnc?.toString("utf8")).not.toContain("60000");
    const rem = await t.prisma.reminder.findFirstOrThrow({ where: { sourceType: "medication", sourceId: m.id } });
    expect(rem).toMatchObject({ active: true, title: "Refill Vitamin D" });
    expect(rem.title).not.toContain("60000");

    await t.call("PATCH", `/health/medications/${m.id}`, { refillDate: "2027-03-01" });
    expect((await t.call("GET", "/health/medications")).body[0]).toMatchObject({ refillSoon: false, dosage: "60000 IU weekly" });
  });

  it("stops reminding once the course has ended or the medication is removed", async () => {
    const t = await ready();
    const m = (await t.call("POST", "/health/medications", { name: "Antibiotic", startDate: "2027-01-01", endDate: "2027-01-08", refillDate: "2027-01-12" })).body;
    expect(m.active).toBe(false);
    expect(await t.prisma.reminder.count({ where: { sourceId: m.id, active: true } })).toBe(0);
    expect((await t.call("POST", "/health/medications", { name: "x", startDate: "2027-02-01", endDate: "2027-01-01" })).status).toBe(400);
  });

  it("appears on the dashboard summary", async () => {
    const t = await ready();
    await t.call("POST", "/health/appointments", { title: "Checkup", date: "2027-01-12" });
    await t.call("POST", "/health/medications", { name: "Iron", refillDate: "2027-01-13" });
    const d = (await t.call("GET", "/dashboard/summary")).body;
    expect(d.health.upcomingAppointments).toHaveLength(1);
    expect(d.health.refillsSoon).toEqual([expect.objectContaining({ name: "Iron" })]);
  });
});

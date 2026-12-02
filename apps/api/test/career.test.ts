import { describe, expect, it } from "vitest";
import { setup } from "./helpers.js";

// Test clock: 2027-01-10.
const ready = async () => {
  const t = await setup();
  await t.login();
  return t;
};
const active = (t: Awaited<ReturnType<typeof ready>>, sourceId: string) => t.prisma.reminder.count({ where: { sourceId, active: true } });

describe("applications", () => {
  it("tracks stages, encrypts notes and reminds about the next step", async () => {
    const t = await ready();
    const a = (await t.call("POST", "/career/applications", { company: "Acme", role: "Engineer", nextStep: "Phone screen", nextStepOn: "2027-01-20", notes: "Referral from Sam" })).body;
    expect(a).toMatchObject({ company: "Acme", stage: "APPLIED", open: true, notes: "Referral from Sam" });
    expect((await t.prisma.jobApplication.findFirstOrThrow()).notesEnc?.toString("utf8")).not.toContain("Sam");
    const rem = await t.prisma.reminder.findFirstOrThrow({ where: { sourceType: "job_application", sourceId: a.id } });
    expect(rem).toMatchObject({ active: true, title: "Phone screen: Acme" });
    expect(JSON.stringify(rem)).not.toContain("Sam");

    await t.call("PATCH", `/career/applications/${a.id}`, { stage: "INTERVIEWING", nextStepOn: "2027-01-25" });
    expect((await t.prisma.reminder.findFirstOrThrow({ where: { sourceId: a.id } })).dueAt.toISOString().slice(0, 10)).toBe("2027-01-25");

    await t.call("PATCH", `/career/applications/${a.id}`, { stage: "REJECTED" });
    expect(await active(t, a.id)).toBe(0);
    expect((await t.call("GET", "/career/applications")).body).toHaveLength(0);
    expect((await t.call("GET", "/career/applications?status=closed")).body).toHaveLength(1);
  });

  it("flags a missed next step and rejects unknown stages", async () => {
    const t = await ready();
    await t.call("POST", "/career/applications", { company: "Old Co", role: "Dev", nextStepOn: "2027-01-02" });
    expect((await t.call("GET", "/career/applications")).body[0].overdue).toBe(true);
    expect((await t.call("POST", "/career/applications", { company: "X", role: "Y", stage: "MAYBE" })).status).toBe(400);
  });

  it("removes the reminder when deleted", async () => {
    const t = await ready();
    const a = (await t.call("POST", "/career/applications", { company: "Acme", role: "Dev", nextStepOn: "2027-01-20" })).body;
    expect((await t.call("DELETE", `/career/applications/${a.id}`)).status).toBe(204);
    expect(await active(t, a.id)).toBe(0);
    expect((await t.call("PATCH", `/career/applications/${a.id}`, { stage: "OFFER" })).status).toBe(404);
  });
});

describe("certifications", () => {
  it("reminds before expiry and flags expiring and expired ones", async () => {
    const t = await ready();
    const soon = (await t.call("POST", "/career/certifications", { name: "AWS SA", issuer: "Amazon", issuedOn: "2024-02-01", expiresOn: "2027-02-20" })).body;
    const gone = (await t.call("POST", "/career/certifications", { name: "Old cert", expiresOn: "2026-12-01" })).body;
    const later = (await t.call("POST", "/career/certifications", { name: "Long cert", expiresOn: "2029-01-01" })).body;
    expect(soon).toMatchObject({ expiringSoon: true, expired: false });
    expect(gone).toMatchObject({ expired: true, expiringSoon: false });
    expect(later).toMatchObject({ expiringSoon: false, expired: false });
    expect(await active(t, soon.id)).toBe(1);
    const s = (await t.call("GET", "/dashboard/summary")).body.career;
    expect(s.certificationsExpiring.map((c: { name: string }) => c.name)).toEqual(["Old cert", "AWS SA"]);
  });

  it("validates dates and linked documents", async () => {
    const t = await ready();
    expect((await t.call("POST", "/career/certifications", { name: "x", issuedOn: "2027-01-01", expiresOn: "2026-01-01" })).status).toBe(400);
    expect((await t.call("POST", "/career/certifications", { name: "x", documentId: "6f1c0f4e-0000-4000-8000-000000000000" })).status).toBe(400);
  });

  it("follows edits and deletion", async () => {
    const t = await ready();
    const c = (await t.call("POST", "/career/certifications", { name: "PMP", expiresOn: "2027-06-01" })).body;
    await t.call("PATCH", `/career/certifications/${c.id}`, { expiresOn: null });
    expect(await active(t, c.id)).toBe(0);
    await t.call("PATCH", `/career/certifications/${c.id}`, { expiresOn: "2027-07-01" });
    expect(await active(t, c.id)).toBe(1);
    await t.call("DELETE", `/career/certifications/${c.id}`);
    expect(await active(t, c.id)).toBe(0);
  });
});

describe("goals and skills", () => {
  it("manages goals and shows the active count on the dashboard", async () => {
    const t = await ready();
    const g = (await t.call("POST", "/career/goals", { title: "Become tech lead", targetDate: "2027-12-31" })).body;
    await t.call("POST", "/career/goals", { title: "Learn Rust" });
    expect((await t.call("GET", "/dashboard/summary")).body.career.activeGoals).toBe(2);
    await t.call("PATCH", `/career/goals/${g.id}`, { status: "ACHIEVED" });
    expect((await t.call("GET", "/dashboard/summary")).body.career.activeGoals).toBe(1);
    expect((await t.call("DELETE", `/career/goals/${g.id}`)).status).toBe(204);
    expect((await t.call("GET", "/career/goals")).body).toHaveLength(1);
  });

  it("shows the gap between a skill's level and its target", async () => {
    const t = await ready();
    await t.call("POST", "/career/skills", { name: "SQL", level: 3, targetLevel: 5 });
    await t.call("POST", "/career/skills", { name: "Go", level: 4, targetLevel: 3 });
    const skills = (await t.call("GET", "/career/skills")).body;
    expect(skills.map((s: { name: string; gap: number }) => [s.name, s.gap])).toEqual([["Go", 0], ["SQL", 2]]);
    expect((await t.call("POST", "/career/skills", { name: "x", level: 9 })).status).toBe(400);
  });
});

import { describe, expect, it } from "vitest";
import { setup } from "./helpers.js";

const R = (r: number) => r * 100;
// Test clock: 2027-01-10.
const ready = async () => {
  const t = await setup();
  await t.login();
  return t;
};
const goal = { name: "Emergency fund", kind: "emergency_fund", targetAmount: R(600_000), targetDate: "2027-12-31", openingAmount: R(100_000), monthlyContribution: R(20_000) };

describe("savings goals", () => {
  it("shows progress, the needed monthly amount and whether the plan is enough", async () => {
    const t = await ready();
    const g = (await t.call("POST", "/savings/goals", goal)).body;
    expect(g).toMatchObject({ current: R(100_000), progressPct: 16.7, remaining: R(500_000), monthsLeft: 11, status: "behind" });
    expect(g.requiredMonthly).toBe(4_545_455); // 5,00,000 over 11 months, rounded up to the paise
    expect(g.shortfallMonthly).toBe(4_545_455 - R(20_000));
    expect(g.expectedAchievementMonth).toBe("2029-01"); // 20,000 a month needs 25 months

    const enough = (await t.call("PATCH", `/savings/goals/${g.id}`, { monthlyContribution: R(50_000) })).body;
    expect(enough).toMatchObject({ status: "on_track", onTrack: true, expectedAchievementMonth: "2027-10", name: "Emergency fund" });
  });

  it("adds contributions and withdrawals to current savings", async () => {
    const t = await ready();
    const g = (await t.call("POST", "/savings/goals", goal)).body;
    await t.call("POST", `/savings/goals/${g.id}/contributions`, { amount: R(30_000), month: "2027-01" });
    const withdrawal = (await t.call("POST", `/savings/goals/${g.id}/contributions`, { amount: -R(5_000), note: "Car repair" })).body;
    const view = (await t.call("GET", `/savings/goals/${g.id}`)).body;
    expect(view.current).toBe(R(125_000));
    expect(view.contributions).toHaveLength(2);
    expect((await t.call("DELETE", `/savings/contributions/${withdrawal.id}`)).status).toBe(204);
    expect((await t.call("GET", `/savings/goals/${g.id}`)).body.current).toBe(R(130_000));
    expect((await t.call("POST", `/savings/goals/${g.id}/contributions`, { amount: 0 })).status).toBe(400);
  });

  it("is complete once the target is reached", async () => {
    const t = await ready();
    const g = (await t.call("POST", "/savings/goals", { ...goal, openingAmount: R(600_000) })).body;
    expect(g).toMatchObject({ status: "complete", progressPct: 100, requiredMonthly: 0, remaining: 0 });
  });

  it("compares planned with actual saving", async () => {
    const t = await ready();
    const g = (await t.call("POST", "/savings/goals", { ...goal, openingAmount: 0, monthlyContribution: R(10_000), startMonth: "2026-11" })).body;
    await t.call("POST", `/savings/goals/${g.id}/contributions`, { amount: R(10_000), month: "2026-11" });
    await t.call("POST", `/savings/goals/${g.id}/contributions`, { amount: R(15_000), month: "2027-01" });
    const v = (await t.call("GET", `/savings/goals/${g.id}`)).body;
    expect(v.planVsActual.rows.map((r: { month: string; difference: number }) => [r.month, r.difference])).toEqual([["2026-11", 0], ["2026-12", -R(10_000)], ["2027-01", R(5_000)]]);
    expect(v.planVsActual.behindBy).toBe(R(5_000));
  });

  it("works without a date, projects by year, and can be archived", async () => {
    const t = await ready();
    const g = (await t.call("POST", "/savings/goals", { name: "Someday", targetAmount: R(100_000), monthlyContribution: R(5_000) })).body;
    expect(g).toMatchObject({ status: "no_date", monthsLeft: null, requiredMonthly: 0 });
    expect(g.expected.byMonth).toHaveLength(24);
    expect(g.expected.byYear[0]).toMatchObject({ year: 2027, balance: R(5_000) * 12 });
    await t.call("PATCH", `/savings/goals/${g.id}`, { archived: true });
    expect((await t.call("GET", "/savings/goals")).body).toEqual([]);
    expect(((await t.call("GET", "/savings/goals?archived=1")).body as unknown[]).length).toBe(1);
  });

  it("uses an expected return in projections when given", async () => {
    const t = await ready();
    const flat = (await t.call("POST", "/savings/goals", { ...goal, targetDate: "2028-12-31", monthlyContribution: 0 })).body;
    const grow = (await t.call("POST", "/savings/goals", { ...goal, targetDate: "2028-12-31", monthlyContribution: 0, expectedAnnualRatePct: 8 })).body;
    expect(grow.requiredMonthly).toBeLessThan(flat.requiredMonthly);
  });

  it("validates input", async () => {
    const t = await ready();
    expect((await t.call("POST", "/savings/goals", { ...goal, targetAmount: 0 })).status).toBe(400);
    expect((await t.call("POST", "/savings/goals", { ...goal, kind: "nonsense" })).status).toBe(400);
    expect((await t.call("POST", "/savings/goals", { ...goal, targetDate: "next year" })).status).toBe(400);
    expect((await t.call("GET", "/savings/goals/11111111-1111-4111-8111-111111111111")).status).toBe(404);
  });
});

describe("investments", () => {
  it("tracks gain, keeps value history and only the newest reading is current", async () => {
    const t = await ready();
    const i = (await t.call("POST", "/savings/investments", { name: "Index fund", kind: "mutual_fund", investedAmount: R(100_000), currentValue: R(110_000), valueAsOf: "2027-01-05" })).body;
    expect(i).toMatchObject({ gain: R(10_000), gainPct: 10, stale: false });
    await t.call("POST", `/savings/investments/${i.id}/value`, { value: R(120_000), asOf: "2027-01-09" });
    const older = (await t.call("POST", `/savings/investments/${i.id}/value`, { value: R(90_000), asOf: "2026-12-01" })).body;
    expect(older.currentValue).toBe(R(120_000)); // an older reading does not replace the newest
    const d = (await t.call("GET", `/savings/investments/${i.id}`)).body;
    expect(d.history.map((h: { value: number }) => h.value)).toEqual([R(120_000), R(110_000), R(90_000)]);
    expect((await t.call("POST", `/savings/investments/${i.id}/value`, { value: 1, asOf: "2027-02-01" })).status).toBe(400);
  });

  it("flags market values that have not been refreshed, but not deposits", async () => {
    const t = await ready();
    await t.call("POST", "/savings/investments", { name: "Old fund", kind: "mutual_fund", investedAmount: 1, currentValue: 1, valueAsOf: "2026-11-01" });
    await t.call("POST", "/savings/investments", { name: "Savings", kind: "savings_account", investedAmount: 1, currentValue: 1, valueAsOf: "2026-11-01" });
    const rows = (await t.call("GET", "/savings/investments")).body as { name: string; stale: boolean }[];
    expect(rows.map((r) => [r.name, r.stale])).toEqual([["Old fund", true], ["Savings", false]]);
    expect((await t.call("GET", "/savings/summary")).body.staleCount).toBe(1);
  });

  it("shows a fixed deposit's maturity as an estimate unless the bank's figure is entered", async () => {
    const t = await ready();
    const fd = { name: "Bank FD", kind: "fd", investedAmount: R(100_000), currentValue: R(100_000), annualRatePct: 8, startDate: "2026-01-01", maturityDate: "2027-01-01" };
    const est = (await t.call("POST", "/savings/investments", fd)).body;
    expect(est.maturity).toEqual({ amount: 10_824_322, estimated: true });
    const stated = (await t.call("PATCH", `/savings/investments/${est.id}`, { maturityAmount: R(108_000) })).body;
    expect(stated.maturity).toEqual({ amount: R(108_000), estimated: false });
  });

  it("reminds before maturity and stops when closed or deleted", async () => {
    const t = await ready();
    const i = (await t.call("POST", "/savings/investments", { name: "Bank FD", kind: "fd", investedAmount: R(50_000), currentValue: R(50_000), maturityDate: "2027-03-01" })).body;
    const active = () => t.prisma.reminder.count({ where: { sourceType: "investment", sourceId: i.id, active: true } });
    expect(await active()).toBe(1);
    await t.call("PATCH", `/savings/investments/${i.id}`, { closed: true });
    expect(await active()).toBe(0);
    expect((await t.call("GET", "/savings/investments")).body).toEqual([]);
    await t.call("PATCH", `/savings/investments/${i.id}`, { closed: false });
    expect(await active()).toBe(1);
    await t.call("DELETE", `/savings/investments/${i.id}`);
    expect(await active()).toBe(0);
  });

  it("validates input", async () => {
    const t = await ready();
    expect((await t.call("POST", "/savings/investments", { name: "x", kind: "crypto", investedAmount: 1, currentValue: 1 })).status).toBe(400);
    expect((await t.call("POST", "/savings/investments", { name: "x", kind: "fd", investedAmount: -1, currentValue: 1 })).status).toBe(400);
  });
});

describe("savings summary and dashboard", () => {
  it("totals holdings, groups by kind and lists goal progress", async () => {
    const t = await ready();
    await t.call("POST", "/savings/investments", { name: "FD", kind: "fd", investedAmount: R(100_000), currentValue: R(104_000) });
    await t.call("POST", "/savings/investments", { name: "Fund", kind: "mutual_fund", investedAmount: R(50_000), currentValue: R(45_000) });
    await t.call("POST", "/savings/goals", goal);
    const s = (await t.call("GET", "/savings/summary")).body;
    expect(s).toMatchObject({ totalInvested: R(150_000), totalValue: R(149_000), gain: -R(1_000), byKind: { fd: R(104_000), mutual_fund: R(45_000) }, plannedMonthlyContributions: R(20_000) });
    expect(s.goals).toEqual([expect.objectContaining({ name: "Emergency fund", progressPct: 16.7, status: "behind" })]);
    const d = (await t.call("GET", "/dashboard/summary")).body;
    expect(d.savings).toMatchObject({ totalValue: R(149_000), staleCount: 0 });
    expect(d.savings.goals).toHaveLength(1);
  });

  it("requires sign-in", async () => {
    const t = await setup();
    expect((await t.call("GET", "/savings/summary")).status).toBe(401);
  });
});

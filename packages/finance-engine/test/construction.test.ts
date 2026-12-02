// Synthetic project, not real data.
import { describe, expect, it } from "vitest";
import {
  budgetRollup, buildAlerts, contractorSummaries, currentStage, estimateFinalCost, findDependencyCycle, monthlyExpenses,
  projectSchedule, rupees as R, type ExpenseInput, type StageInput,
} from "../src/index.js";

const cats = [
  { id: "found", name: "Foundation", approved: R(400_000) },
  { id: "elec", name: "Electrical", approved: R(150_000), revised: R(180_000) },
  { id: "paint", name: "Painting", approved: R(100_000) },
];
const exp = (id: string, categoryId: string, amount: number, status: "PAID" | "COMMITTED", date = "2027-02-10", extra: Partial<ExpenseInput> = {}): ExpenseInput =>
  ({ id, categoryId, amount: R(amount), status, date, ...extra });

describe("budgetRollup", () => {
  it("separates committed from paid and uses the revised budget", () => {
    const r = budgetRollup(cats, [
      exp("1", "found", 300_000, "PAID"), exp("2", "found", 150_000, "COMMITTED"),
      exp("3", "elec", 100_000, "PAID"),
    ]);
    const f = r.categories.find((c) => c.id === "found")!;
    expect(f).toMatchObject({ paid: R(300_000), committed: R(150_000), used: R(450_000), remaining: -R(50_000), overrun: R(50_000) });
    expect(f.pctUsed).toBeCloseTo(1.125);
    const e = r.categories.find((c) => c.id === "elec")!;
    expect(e.budget).toBe(R(180_000));
    expect(e.remaining).toBe(R(80_000));
    expect(r.totals).toMatchObject({ approved: R(650_000), budget: R(680_000), paid: R(400_000), committed: R(150_000), remaining: R(130_000), overrun: R(50_000) });
  });

  it("never drops an expense with an unknown category", () => {
    const r = budgetRollup(cats, [exp("1", "gone", 5_000, "PAID")]);
    expect(r.uncategorised.paid).toBe(R(5_000));
    expect(r.totals.paid).toBe(R(5_000));
  });

  it("rejects fractional paise", () => {
    expect(() => budgetRollup(cats, [{ ...exp("1", "found", 1, "PAID"), amount: 10.5 }])).toThrow();
  });
});

describe("estimateFinalCost", () => {
  it("keeps overruns, assumes unspent budgets will be spent, and finds the funding gap", () => {
    const r = budgetRollup(cats, [exp("1", "found", 450_000, "PAID"), exp("2", "elec", 50_000, "PAID")]);
    const e = estimateFinalCost(r, R(650_000));
    expect(e.estimatedFinalCost).toBe(R(450_000 + 180_000 + 100_000));
    expect(e.remainingFundsRequired).toBe(R(730_000 - 500_000));
    expect(e.fundingGap).toBe(R(80_000));
    expect(estimateFinalCost(r, R(900_000)).fundingGap).toBe(0);
    expect(estimateFinalCost(r).fundingGap).toBeNull();
  });
});

describe("contractorSummaries", () => {
  it("computes what is paid and what is pending against the contract", () => {
    const s = contractorSummaries(
      [{ id: "a", name: "Mason", contractAmount: R(500_000) }, { id: "b", name: "Electrician" }],
      [exp("1", "found", 200_000, "PAID", "2027-02-01", { contractorId: "a" }), exp("2", "found", 60_000, "COMMITTED", "2027-03-01", { contractorId: "a" }),
       exp("3", "elec", 25_000, "COMMITTED", "2027-03-01", { contractorId: "b" })],
    );
    expect(s[0]).toMatchObject({ paid: R(200_000), committedUnpaid: R(60_000), pending: R(300_000), overpaid: false });
    expect(s[1]).toMatchObject({ contractAmount: null, pending: R(25_000) });
  });
  it("flags overpayment", () => {
    const [s] = contractorSummaries([{ id: "a", name: "Mason", contractAmount: R(100) }], [exp("1", "found", 150, "PAID", "2027-02-01", { contractorId: "a" })]);
    expect(s!.overpaid).toBe(true);
    expect(s!.pending).toBe(0);
  });
});

const stage = (id: string, o: Partial<StageInput> = {}): StageInput => ({
  id, name: id, status: "NOT_STARTED", completionPct: 0, plannedStart: null, plannedEnd: null, dependsOn: [], ...o,
});

describe("schedule", () => {
  it("detects dependency loops", () => {
    expect(findDependencyCycle([stage("a", { dependsOn: ["b"] }), stage("b", { dependsOn: ["c"] }), stage("c", { dependsOn: ["a"] })])).toEqual(["a", "b", "c", "a"]);
    expect(findDependencyCycle([stage("a"), stage("b", { dependsOn: ["a"] })])).toBeNull();
    expect(() => projectSchedule([stage("a", { dependsOn: ["a"] })], "2027-01-01")).toThrow(/loop/);
  });

  it("pushes later stages out when an earlier one slips", () => {
    const today = "2027-03-01";
    const p = projectSchedule([
      stage("found", { status: "IN_PROGRESS", completionPct: 50, plannedStart: "2027-01-01", plannedEnd: "2027-02-10" }), // 40 days, half left: ends 21 Mar
      stage("walls", { plannedStart: "2027-02-11", plannedEnd: "2027-03-11", dependsOn: ["found"] }), // 28 days
    ], today);
    const [f, w] = p.stages as [typeof p.stages[number], typeof p.stages[number]];
    expect(f.projectedEnd).toBe("2027-03-21");
    expect(f.delayDays).toBe(39);
    expect(f.delayed).toBe(true);
    expect(w.projectedStart).toBe("2027-03-21");
    expect(w.projectedEnd).toBe("2027-04-18");
    expect(w.waitingOn).toEqual(["found"]);
    expect(p.plannedCompletion).toBe("2027-03-11");
    expect(p.projectedCompletion).toBe("2027-04-18");
    expect(p.delayDays).toBe(38);
    expect(currentStage(p)!.id).toBe("found");
  });

  it("keeps a future stage on its planned dates when nothing is late", () => {
    const p = projectSchedule([stage("paint", { plannedStart: "2027-06-01", plannedEnd: "2027-06-15" })], "2027-03-01");
    expect(p.stages[0]).toMatchObject({ projectedStart: "2027-06-01", projectedEnd: "2027-06-15", delayDays: 0, delayed: false });
  });

  it("starts an overdue unstarted stage today", () => {
    const p = projectSchedule([stage("a", { plannedStart: "2027-01-01", plannedEnd: "2027-01-11" })], "2027-02-01");
    expect(p.stages[0]).toMatchObject({ projectedStart: "2027-02-01", projectedEnd: "2027-02-11", delayDays: 31, delayed: true });
  });

  it("uses actual dates for finished stages and never calls them delayed", () => {
    const p = projectSchedule([stage("a", { status: "DONE", plannedStart: "2027-01-01", plannedEnd: "2027-01-11", actualStart: "2027-01-03", actualEnd: "2027-01-20" })], "2027-02-01");
    expect(p.stages[0]).toMatchObject({ projectedEnd: "2027-01-20", delayDays: 9, delayed: false, completionPct: 100 });
    expect(currentStage(p)).toBeNull();
  });
});

describe("monthlyExpenses", () => {
  it("groups by month, oldest first", () => {
    expect(monthlyExpenses([exp("1", "found", 100, "PAID", "2027-03-02"), exp("2", "found", 50, "COMMITTED", "2027-03-20"), exp("3", "found", 10, "PAID", "2027-02-02")]))
      .toEqual([{ month: "2027-02", paid: R(10), committed: 0 }, { month: "2027-03", paid: R(100), committed: R(50) }]);
  });
});

describe("buildAlerts", () => {
  it("raises each kind of alert, most severe first", () => {
    const today = "2027-03-01";
    const expenses = [
      exp("1", "found", 450_000, "PAID", "2027-02-01", { contractorId: "m" }),
      exp("2", "elec", 20_000, "COMMITTED", "2027-02-20", { contractorId: "e", invoiceNumber: "E-1" }),
    ];
    const rollup = budgetRollup(cats, expenses);
    const alerts = buildAlerts({
      today, rollup, estimate: estimateFinalCost(rollup, R(600_000)),
      schedule: projectSchedule([stage("found", { status: "IN_PROGRESS", completionPct: 10, plannedStart: "2027-01-01", plannedEnd: "2027-02-01" })], today),
      milestones: [
        { id: "m1", name: "Slab payment", amount: R(100_000), dueDate: "2027-02-25", status: "PENDING", contractorId: "m" },
        { id: "m2", name: "Plumbing advance", amount: R(30_000), dueDate: "2027-03-10", status: "PENDING" },
        { id: "m3", name: "Far away", amount: R(1), dueDate: "2027-09-01", status: "PENDING" },
        { id: "m4", name: "Done", amount: R(1), dueDate: "2027-01-01", status: "PAID" },
      ],
      contractors: [{ id: "m", name: "Mason", warrantyUntil: "2027-03-30" }, { id: "e", name: "Electrician" }],
      expenses,
    });
    const kinds = alerts.map((a) => a.kind);
    expect(kinds).toEqual(expect.arrayContaining(["category_overrun", "funding_gap", "stage_delayed", "milestone_overdue", "milestone_due", "contractor_pending", "missing_invoice", "warranty_expiring"]));
    expect(kinds.filter((k) => k === "milestone_due")).toHaveLength(1);
    expect(alerts.map((a) => a.severity)).toEqual([...alerts.map((a) => a.severity)].sort((a, b) => ["high", "medium", "info"].indexOf(a) - ["high", "medium", "info"].indexOf(b)));
    expect(alerts.find((a) => a.kind === "category_overrun")!.message).toContain("Foundation");
    expect(alerts.find((a) => a.kind === "milestone_overdue")!.message).toContain("to Mason");
  });
  it("is quiet when everything is on track", () => {
    const rollup = budgetRollup(cats, [exp("1", "found", 100_000, "PAID", "2027-02-01", { invoiceNumber: "A" })]);
    expect(buildAlerts({ today: "2027-03-01", rollup, estimate: estimateFinalCost(rollup, R(1_000_000)), schedule: projectSchedule([], "2027-03-01"), milestones: [], contractors: [], expenses: [] })).toEqual([]);
  });
});

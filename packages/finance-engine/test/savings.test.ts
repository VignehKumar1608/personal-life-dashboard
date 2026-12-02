// Synthetic figures, not real data.
import { describe, expect, it } from "vitest";
import {
  fixedDepositMaturity, goalProgressPct, planVsActual, projectSavings, recurringDepositMaturity, requiredMonthlyContribution, rupees as R, targetAchievementMonth,
} from "../src/index.js";

describe("projectSavings", () => {
  it("adds contributions and interest month by month", () => {
    const s = projectSavings({ opening: 0, monthlyContribution: R(10_000), annualRatePct: 12, startMonth: "2027-01", months: 2 });
    expect(s.map((m) => [m.month, m.interest, m.balance])).toEqual([["2027-01", 0, R(10_000)], ["2027-02", R(100), R(20_100)]]);
  });
  it("is plain addition with no return assumed", () => {
    const s = projectSavings({ opening: R(5_000), monthlyContribution: R(1_000), startMonth: "2027-11", months: 3 });
    expect(s.map((m) => m.balance)).toEqual([R(6_000), R(7_000), R(8_000)]);
    expect(s[2]!.month).toBe("2028-01");
  });
});

describe("targetAchievementMonth", () => {
  it("finds the month the target is reached", () => {
    expect(targetAchievementMonth({ opening: 0, monthlyContribution: R(10_000), target: R(30_000), startMonth: "2027-01" })).toBe("2027-03");
  });
  it("is the start month when already reached and null when it cannot be reached", () => {
    expect(targetAchievementMonth({ opening: R(50_000), monthlyContribution: 0, target: R(30_000), startMonth: "2027-01" })).toBe("2027-01");
    expect(targetAchievementMonth({ opening: R(10_000), monthlyContribution: 0, target: R(30_000), startMonth: "2027-01" })).toBeNull();
  });
  it("lets returns alone get there", () => {
    expect(targetAchievementMonth({ opening: R(100_000), monthlyContribution: 0, annualRatePct: 12, target: R(110_000), startMonth: "2027-01" })).toBe("2027-10");
  });
});

describe("requiredMonthlyContribution", () => {
  it("splits the gap evenly with no return", () => {
    expect(requiredMonthlyContribution({ opening: R(100_000), target: R(700_000), months: 12 })).toBe(R(50_000));
  });
  it("rounds up so the target is really met", () => {
    const c = requiredMonthlyContribution({ opening: 0, target: R(100_000), months: 7 });
    const last = (x: number) => projectSavings({ opening: 0, monthlyContribution: x, startMonth: "2027-01", months: 7 }).at(-1)!.balance;
    expect(last(c)).toBeGreaterThanOrEqual(R(100_000));
    expect(last(c - 1)).toBeLessThan(R(100_000));
  });
  it("needs less with a return, and nothing when already there", () => {
    const flat = requiredMonthlyContribution({ opening: 0, target: R(500_000), months: 24 });
    const growth = requiredMonthlyContribution({ opening: 0, target: R(500_000), months: 24, annualRatePct: 8 });
    expect(growth).toBeLessThan(flat);
    expect(requiredMonthlyContribution({ opening: R(600_000), target: R(500_000), months: 24 })).toBe(0);
  });
  it("is consistent with the projection for a range of inputs", () => {
    for (const [openingR, targetR, months, rate] of [[0, 123_457, 11, 7.5], [2_000, 90_000, 36, 6], [1, 1_000_000, 120, 9]] as const) {
      const opening = R(openingR);
      const t = R(targetR);
      const c = requiredMonthlyContribution({ opening, target: t, months, annualRatePct: rate });
      const end = (x: number) => projectSavings({ opening, monthlyContribution: x, annualRatePct: rate, startMonth: "2027-01", months }).at(-1)!.balance;
      expect(end(c)).toBeGreaterThanOrEqual(t);
      expect(end(c - 1)).toBeLessThan(t);
    }
  });
  it("rejects a zero-month target", () => {
    expect(() => requiredMonthlyContribution({ opening: 0, target: 100, months: 0 })).toThrow();
  });
});

describe("goalProgressPct", () => {
  it("clamps and rounds", () => {
    expect(goalProgressPct(R(25_000), R(100_000))).toBe(25);
    expect(goalProgressPct(R(33_333), R(100_000))).toBe(33.3);
    expect(goalProgressPct(R(150_000), R(100_000))).toBe(100);
    expect(goalProgressPct(-5, R(100))).toBe(0);
    expect(goalProgressPct(0, 0)).toBe(100);
  });
});

describe("deposits", () => {
  it("compounds a fixed deposit quarterly", () => {
    // 1,00,000 at 8% for 12 months: 1,00,000 x 1.02^4
    expect(fixedDepositMaturity({ principal: R(100_000), annualRatePct: 8, months: 12 })).toBe(10_824_322);
    expect(fixedDepositMaturity({ principal: R(100_000), annualRatePct: 0, months: 12 })).toBe(R(100_000));
  });
  it("gives a recurring deposit between the plain total and one year of full-term interest", () => {
    const m = recurringDepositMaturity({ monthlyDeposit: R(1_000), annualRatePct: 6, months: 12 });
    expect(m).toBeGreaterThan(R(12_000));
    expect(m).toBeLessThan(R(12_000) * 1.06);
    expect(recurringDepositMaturity({ monthlyDeposit: R(1_000), annualRatePct: 0, months: 12 })).toBe(R(12_000));
  });
});

describe("planVsActual", () => {
  it("tracks the running difference and counts missing months as nothing saved", () => {
    const rows = planVsActual({ plannedMonthly: R(5_000), fromMonth: "2027-01", toMonth: "2027-03", actualByMonth: { "2027-01": R(5_000), "2027-03": R(7_000) } });
    expect(rows.map((r) => [r.actual, r.difference, r.cumulativeDifference])).toEqual([
      [R(5_000), 0, 0], [0, -R(5_000), -R(5_000)], [R(7_000), R(2_000), -R(3_000)],
    ]);
  });
});

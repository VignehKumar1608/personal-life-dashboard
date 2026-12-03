import { describe, expect, it } from "vitest";
import { readGoal, weightJourney } from "./weight";

const goal = { startKg: 90, targetKg: 80, startedOn: "2026-11-01", targetDate: "2027-03-01" };

describe("weightJourney", () => {
  it("uses the start weight until there is a reading", () => {
    const j = weightJourney(goal, [], "2026-12-03");
    expect(j.currentKg).toBe(90);
    expect(j.pct).toBe(0);
    expect(j.perWeek).toBeNull();
  });
  it("works out progress, pace and the projected date", () => {
    const j = weightJourney(goal, [
      { measuredOn: "2026-11-05", kg: 90 }, { measuredOn: "2026-11-19", kg: 88 }, { measuredOn: "2026-12-03", kg: 86 },
    ], "2026-12-03");
    expect(j.lostKg).toBe(4);
    expect(j.remainingKg).toBe(6);
    expect(j.pct).toBe(40);
    expect(j.perWeek).toBe(1.0);
    expect(j.etaYmd).toBe("2027-01-14"); // 6 kg at 1 kg a week is 42 days
    expect(j.onTrack).toBe(true);
  });
  it("says not on track when the pace misses the target date", () => {
    const j = weightJourney({ ...goal, targetDate: "2026-12-20" }, [{ measuredOn: "2026-11-19", kg: 88 }, { measuredOn: "2026-12-03", kg: 86 }], "2026-12-03");
    expect(j.onTrack).toBe(false);
  });
  it("marks the goal reached and caps progress at 100", () => {
    const j = weightJourney(goal, [{ measuredOn: "2026-12-01", kg: 79 }], "2026-12-03");
    expect(j.reached).toBe(true);
    expect(j.pct).toBe(100);
    expect(j.remainingKg).toBe(0);
  });
  it("gives no pace when gaining or with readings under a week apart", () => {
    expect(weightJourney(goal, [{ measuredOn: "2026-12-01", kg: 90 }, { measuredOn: "2026-12-03", kg: 89 }], "2026-12-03").perWeek).toBeNull();
    const up = weightJourney(goal, [{ measuredOn: "2026-11-19", kg: 88 }, { measuredOn: "2026-12-03", kg: 89 }], "2026-12-03");
    expect(up.perWeek).toBe(-0.5);
    expect(up.etaYmd).toBeNull();
  });
});

describe("readGoal", () => {
  it("reads a saved goal and ignores junk", () => {
    expect(readGoal({ weightGoal: { startKg: 90, targetKg: 80, startedOn: "2026-11-01" } })).toEqual({ startKg: 90, targetKg: 80, startedOn: "2026-11-01", targetDate: null });
    expect(readGoal({})).toBeNull();
    expect(readGoal({ weightGoal: { startKg: "x" } })).toBeNull();
  });
});

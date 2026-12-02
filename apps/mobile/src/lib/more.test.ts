import { describe, expect, it } from "vitest";
import { isYmd, kindLabel, parseOptionalDate, progressWidth, stageLabel } from "./more";

describe("parseOptionalDate", () => {
  it("accepts blank and real dates", () => {
    expect(parseOptionalDate("  ")).toEqual({ ok: true, value: null });
    expect(parseOptionalDate("2027-03-15")).toEqual({ ok: true, value: "2027-03-15" });
  });
  it("rejects malformed and impossible dates", () => {
    expect(parseOptionalDate("15/03/2027").ok).toBe(false);
    expect(parseOptionalDate("2027-02-30").ok).toBe(false);
    expect(isYmd("2027-13-01")).toBe(false);
  });
});

describe("labels and progress", () => {
  it("falls back to the raw value", () => {
    expect(stageLabel("INTERVIEWING")).toBe("Interviewing");
    expect(stageLabel("NEW")).toBe("NEW");
    expect(kindLabel("fd")).toBe("Fixed deposit");
    expect(kindLabel("x")).toBe("x");
  });
  it("clamps the progress bar", () => {
    expect(progressWidth(-5)).toBe("0%");
    expect(progressWidth(42.4)).toBe("42%");
    expect(progressWidth(140)).toBe("100%");
  });
});

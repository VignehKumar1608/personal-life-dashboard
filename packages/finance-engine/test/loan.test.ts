import { describe, expect, it } from "vitest";
import { buildSchedule, calculateEmi, NegativeAmortizationError, rupees, addMonths, formatINR } from "../src/index.js";

describe("calculateEmi", () => {
  it("matches standard bank EMI figures", () => {
    expect(calculateEmi(rupees(1_000_000), 10, 120)).toBe(rupees(13_215.07));
    expect(calculateEmi(rupees(500_000), 12, 60)).toBe(rupees(11_122.22));
  });
  it("handles zero interest", () => {
    expect(calculateEmi(rupees(1200), 0, 12)).toBe(rupees(100));
  });
});

describe("buildSchedule", () => {
  it("fully repays the loan with the last payment trimmed", () => {
    const s = buildSchedule({ principal: rupees(500_000), annualRatePct: 12, tenureMonths: 60, firstPaymentMonth: "2027-01" });
    expect(s.rows).toHaveLength(60);
    expect(s.completionMonth).toBe("2031-12");
    expect(s.rows.at(-1)!.closingBalance).toBe(0);
    const principalSum = s.rows.reduce((a, r) => a + r.principal + r.prepayment, 0);
    expect(principalSum).toBe(rupees(500_000));
    expect(s.totalPaid).toBe(principalSum + s.totalInterest);
  });
  it("prepayment shortens the loan and saves interest", () => {
    const base = { principal: rupees(500_000), annualRatePct: 12, tenureMonths: 60, firstPaymentMonth: "2027-01" };
    const a = buildSchedule(base);
    const b = buildSchedule({ ...base, prepayments: { "2027-06": rupees(100_000) } });
    expect(b.rows.length).toBeLessThan(a.rows.length);
    expect(b.totalInterest).toBeLessThan(a.totalInterest);
  });
  it("interest-only loans keep principal until maturity", () => {
    const s = buildSchedule({ principal: rupees(200_000), annualRatePct: 18, interestOnly: true, tenureMonths: 12, firstPaymentMonth: "2027-01" });
    expect(s.emi).toBe(rupees(3000));
    expect(s.rows[5]!.closingBalance).toBe(rupees(200_000));
    expect(s.rows.at(-1)!.principal).toBe(rupees(200_000));
    expect(s.totalInterest).toBe(rupees(36_000));
  });
  it("rejects an EMI that never repays the loan", () => {
    expect(() => buildSchedule({ principal: rupees(100_000), annualRatePct: 24, emi: rupees(1000), firstPaymentMonth: "2027-01" }))
      .toThrow(NegativeAmortizationError);
  });
});

describe("helpers", () => {
  it("adds months across years", () => {
    expect(addMonths("2026-11", 3)).toBe("2027-02");
    expect(addMonths("2027-01", -1)).toBe("2026-12");
  });
  it("formats in Indian grouping", () => {
    expect(formatINR(rupees(1234567))).toBe("₹12,34,567.00");
  });
});

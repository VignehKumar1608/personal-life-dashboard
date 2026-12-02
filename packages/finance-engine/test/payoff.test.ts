import { describe, expect, it } from "vitest";
import { compareWithBaseline, requiredExtraForTarget, rupees, simulatePayoff, type PayoffDebt } from "../src/index.js";

const debts: PayoffDebt[] = [
  { id: "gold", name: "Gold loan", balance: rupees(150_000), annualRatePct: 9, minPayment: rupees(1125) }, // interest-only
  { id: "pl", name: "Personal loan", balance: rupees(300_000), annualRatePct: 14, minPayment: rupees(10_253) },
  { id: "cc", name: "Credit card", balance: rupees(40_000), annualRatePct: 42, minPayment: rupees(2000) },
  { id: "pvt", name: "Private loan", balance: rupees(100_000), annualRatePct: 24, minPayment: rupees(2000) }, // interest-only
];

describe("simulatePayoff", () => {
  it("avalanche targets the highest rate first", () => {
    const r = simulatePayoff(debts, { strategy: "avalanche", startMonth: "2027-01", extraMonthly: rupees(15_000) });
    const m = Object.fromEntries(r.debts.map((d) => [d.id, d.payoffMonth]));
    expect(m.cc! < m.pvt!).toBe(true);
    expect(m.pvt! < m.gold!).toBe(true);
    expect(r.debtFreeMonth).not.toBeNull();
    expect(r.timeline.at(-1)!.totalBalance).toBe(0);
  });

  it("snowball clears the smallest balance first", () => {
    const r = simulatePayoff(debts, { strategy: "snowball", startMonth: "2027-01", extraMonthly: rupees(15_000) });
    const first = [...r.debts].sort((a, b) => a.payoffMonth!.localeCompare(b.payoffMonth!))[0]!;
    expect(first.id).toBe("cc");
  });

  it("avalanche never pays more interest than snowball", () => {
    const a = simulatePayoff(debts, { strategy: "avalanche", startMonth: "2027-01", extraMonthly: rupees(15_000) });
    const s = simulatePayoff(debts, { strategy: "snowball", startMonth: "2027-01", extraMonthly: rupees(15_000) });
    expect(a.totalInterest).toBeLessThanOrEqual(s.totalInterest);
  });

  it("custom order is respected", () => {
    const r = simulatePayoff(debts, { strategy: "custom", customOrder: ["gold"], startMonth: "2027-01", extraMonthly: rupees(20_000) });
    const m = Object.fromEntries(r.debts.map((d) => [d.id, d.payoffMonth]));
    expect(m.gold! <= m.pvt!).toBe(true);
  });

  it("money in equals principal plus interest plus charges", () => {
    const withCharge = debts.map((d) => (d.id === "pl" ? { ...d, prepaymentChargePct: 2 } : d));
    const r = simulatePayoff(withCharge, { strategy: "hybrid", startMonth: "2027-01", extraMonthly: rupees(12_000), lumpSums: [{ month: "2027-04", amount: rupees(50_000) }] });
    const principal = debts.reduce((s, d) => s + d.balance, 0);
    expect(r.totalPaid).toBe(principal + r.totalInterest + r.totalPrepaymentCharges);
  });

  it("interest-only debts with no extra never close and warn", () => {
    const r = simulatePayoff([debts[0]!], { strategy: "avalanche", startMonth: "2027-01", rollover: false, maxMonths: 24 });
    expect(r.debtFreeMonth).toBeNull();
    expect(r.warnings.length).toBeGreaterThan(0);
  });

  it("respects no-prepayment debts", () => {
    const locked = debts.map((d) => (d.id === "cc" ? { ...d, noPrepayment: true } : d));
    const r = simulatePayoff(locked, { strategy: "avalanche", startMonth: "2027-01", extraMonthly: rupees(15_000) });
    expect(r.debts.find((d) => d.id === "cc")!.prepaymentCharges).toBe(0);
  });
});

describe("comparison and targets", () => {
  it("reports interest and months saved against the minimum-only baseline", () => {
    const amortizing = debts.filter((d) => d.id === "pl" || d.id === "cc");
    const c = compareWithBaseline(amortizing, { strategy: "avalanche", startMonth: "2027-01", extraMonthly: rupees(10_000) });
    expect(c.interestSaved).toBeGreaterThan(0);
    expect(c.monthsSaved!).toBeGreaterThan(0);
  });
  it("finds the smallest extra amount that meets a target date", () => {
    const sc = { strategy: "avalanche" as const, startMonth: "2027-01" };
    const extra = requiredExtraForTarget(debts, sc, "2029-12", rupees(200_000))!;
    expect(extra).not.toBeNull();
    expect(simulatePayoff(debts, { ...sc, extraMonthly: extra }).debtFreeMonth! <= "2029-12").toBe(true);
    expect(simulatePayoff(debts, { ...sc, extraMonthly: extra - rupees(100) }).debtFreeMonth! > "2029-12").toBe(true);
  });
});

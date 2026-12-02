import { describe, expect, it } from "vitest";
import { effectiveStatus, mergePayments, rupees, summarizeCashFlow } from "../src/index.js";

describe("summarizeCashFlow", () => {
  it("counts card spends once and treats the card bill as a balance payment", () => {
    const s = summarizeCashFlow([
      { kind: "income", amount: rupees(120_000) },
      { kind: "expense", amount: rupees(20_000), fixed: true },
      { kind: "card_spend", amount: rupees(15_000) },
      { kind: "card_payment", amount: rupees(15_000) },
      { kind: "transfer", amount: rupees(50_000) },
      { kind: "debt_payment", principal: rupees(8_000), interest: rupees(4_000) },
      { kind: "savings_contribution", amount: rupees(10_000) },
    ]);
    expect(s.spending).toBe(rupees(35_000));
    expect(s.fixedSpending).toBe(rupees(20_000));
    expect(s.debtPayments).toBe(rupees(12_000));
    expect(s.availableAfterCommitments).toBe(rupees(73_000));
    expect(s.bankOutflow).toBe(rupees(20_000 + 15_000 + 12_000 + 10_000));
    expect(s.savingsRate).toBeCloseTo(10_000 / 120_000);
  });
});

describe("payments", () => {
  it("does not add the same payment twice", () => {
    const existing = [{ debtId: "pl", date: "2027-01-05", amount: rupees(10_253), status: "paid" as const }];
    const { added, duplicates } = mergePayments(existing, [
      { debtId: "pl", date: "2027-01-05", amount: rupees(10_253), status: "paid" },
      { debtId: "pl", date: "2027-02-05", amount: rupees(10_253), status: "paid", externalRef: "UTR123" },
      { debtId: "pl", date: "2027-02-06", amount: rupees(10_253), status: "paid", externalRef: "utr123 " },
    ]);
    expect(added).toHaveLength(1);
    expect(duplicates).toHaveLength(2);
  });
  it("marks unpaid past-due payments overdue", () => {
    expect(effectiveStatus("pending", "2027-01-05", "2027-01-06")).toBe("overdue");
    expect(effectiveStatus("paid", "2027-01-05", "2027-01-06")).toBe("paid");
  });
});

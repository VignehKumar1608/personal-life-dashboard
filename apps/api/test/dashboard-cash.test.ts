// Synthetic household, not real data.
import { beforeEach, describe, expect, it } from "vitest";
import { setup } from "./helpers.js";

type T = Awaited<ReturnType<typeof setup>>;
let t: T;
beforeEach(async () => {
  t = await setup();
  await t.login();
});

const R = (rupees: number) => Math.round(rupees * 100);

async function household() {
  await t.call("POST", "/recurring", { name: "Salary", kind: "INCOME", amount: R(90_000), rrule: "FREQ=MONTHLY;BYMONTHDAY=1", startDate: "2026-01-01" });
  await t.call("POST", "/recurring", { name: "Household", kind: "EXPENSE", amount: R(20_000), rrule: "FREQ=MONTHLY", startDate: "2026-01-01" });
  await t.call("POST", "/recurring", { name: "Health premium", kind: "EXPENSE", amount: R(24_000), rrule: "FREQ=YEARLY", startDate: "2026-01-01" });
  const land = await t.call("POST", "/debts", {
    name: "Plot loan", category: "LAND_LOAN", outstandingPrincipal: R(1_000_000), annualRatePct: 12, emiAmount: R(14_347), emiDueDay: 5,
  });
  const pvt = await t.call("POST", "/debts", {
    name: "Private credit", category: "PRIVATE_FINANCE", outstandingPrincipal: R(300_000), annualRatePct: 24,
    repaymentKind: "interest_only", interestOnlyAmount: R(6_000), othersPayMonthly: R(2_000), emiDueDay: 10,
  });
  const gold = await t.call("POST", "/debts", {
    name: "Gold loan", category: "GOLD_LOAN", outstandingPrincipal: R(100_000), annualRatePct: 12,
    repaymentKind: "bullet", accruedInterest: R(5_000), interestDueDates: ["2027-06-20"],
  });
  return { land: land.body, pvt: pvt.body, gold: gold.body };
}

describe("dashboard summary", () => {
  it("adds up debts, monthly commitments, income and surplus", async () => {
    await household();
    const s = (await t.call("GET", "/dashboard/summary")).body;
    expect(s.asOf).toBe("2027-01-10");
    expect(s.finance.totalDebt).toBe(R(1_400_000));
    expect(s.finance.byCategory).toEqual({ LAND_LOAN: R(1_000_000), PRIVATE_FINANCE: R(300_000), GOLD_LOAN: R(100_000) });
    // Own share only: 14,347 + (6,000 - 2,000); bullet loans have no monthly payment.
    expect(s.finance.monthlyDebtPayments).toBe(R(18_347));
    expect(s.finance.monthlyIncome).toBe(R(90_000));
    expect(s.finance.monthlyFixedExpenses).toBe(R(22_000));
    expect(s.finance.estimatedMonthlySurplus).toBe(R(90_000 - 22_000 - 18_347));
    expect(s.finance.highInterest.map((d: { name: string }) => d.name)).toEqual(["Private credit"]);
    expect(s.finance.debtFreeMonth).toBeNull();
    expect(s.finance.debtFreeNote).toMatch(/interest-only or bullet/);
  });

  it("counts a rate-free instalment debt in the debt-free estimate", async () => {
    await t.call("POST", "/debts", { name: "Family loan", category: "FAMILY_BORROWING", outstandingPrincipal: R(27_000), repaymentKind: "instalment", emiAmount: R(9_000) });
    const f = (await t.call("GET", "/dashboard/summary")).body.finance;
    expect(f.debtFreeMonth).not.toBeNull();
    expect(f.debtFreeNote).toBeNull();
  });

  it("projects cash, with confirmed one-offs and debt settlements only", async () => {
    const { pvt } = await household();
    await t.call("PATCH", "/auth/settings", { openingCash: R(10_000) });
    await t.call("POST", "/planned", { month: "2027-03", name: "PF credit to private lender", amount: R(300_000), debtId: pvt.id, fromCash: false, confirmed: true });
    await t.call("POST", "/planned", { month: "2027-04", name: "Expected bonus", amount: R(50_000), confirmed: false });
    const p = (await t.call("GET", "/dashboard/summary")).body.projection;
    const m = (k: string) => p.months.find((x: { month: string }) => x.month === k);
    expect(m("2027-01").cashEnd).toBe(R(10_000 + 90_000 - 22_000 - 18_347));
    expect(m("2027-03").commitments).toBe(R(22_000 + 18_347)); // still paid in March, settled after
    expect(m("2027-04").commitments).toBe(R(22_000 + 14_347));
    expect(m("2027-06").oneOffNames).toContain("Gold loan due");
    expect(m("2027-06").oneOffs).toBe(-R(5_000 + 6 * 1_000));
    expect(p.unconfirmedItemsExcluded).toBe(1);
    expect(m("2027-04").oneOffs).toBe(0);
  });

  it("lists upcoming payments and renewals", async () => {
    await household();
    await t.call("POST", "/policies", { name: "Term cover", provider: "Sample Life", category: "TERM_LIFE", renewalDate: "2027-02-20", premiumAmount: R(27_600) });
    const s = (await t.call("GET", "/dashboard/summary")).body;
    expect(s.renewals.map((r: { name: string }) => r.name)).toEqual(["Term cover"]);
    // Private credit is due today (10 Jan); its 09:00 notification has passed but it still shows.
    expect(s.upcoming.map((u: { title: string; dueDate: string }) => `${u.dueDate} ${u.title}`)).toEqual([
      "2027-01-10 Private credit payment due", "2027-02-05 Plot loan payment due",
    ]);
  });
});

describe("cash flow", () => {
  it("counts card spends once and never as spending when the bill is paid", async () => {
    const bank = (await t.call("POST", "/accounts", { name: "Salary account", kind: "bank" })).body;
    const card = (await t.call("POST", "/accounts", { name: "Card", kind: "credit_card", card: { creditLimit: R(100_000), statementDay: 20, dueDay: 8 } })).body;
    const tx = (b: object) => t.call("POST", "/transactions", { accountId: bank.id, ...b });
    await tx({ kind: "INCOME", date: "2027-01-01", amount: R(90_000) });
    await tx({ kind: "EXPENSE", date: "2027-01-02", amount: R(10_000), fixed: true });
    await t.call("POST", "/transactions", { accountId: card.id, kind: "CARD_SPEND", date: "2027-01-03", amount: R(5_000) });
    await tx({ kind: "CARD_PAYMENT", date: "2027-01-08", amount: R(5_000), toAccountId: card.id });
    await tx({ kind: "TRANSFER", date: "2027-01-09", amount: R(20_000), toAccountId: card.id });
    const { land } = await household();
    await t.call("POST", `/debts/${land.id}/payments`, { kind: "EMI", paidDate: "2027-01-05", amount: R(14_347) });
    const c = (await t.call("GET", "/cashflow/2027-01")).body;
    expect(c.income).toBe(R(90_000));
    expect(c.spending).toBe(R(15_000));
    expect(c.cardPayments).toBe(R(5_000));
    expect(c.transfers).toBe(R(20_000));
    expect(c.interestAndCharges).toBe(R(10_000));
    expect(c.principalRepaid).toBe(R(4_347));
  });

  it("a retried transaction with the same client id is saved once", async () => {
    const bank = (await t.call("POST", "/accounts", { name: "Bank", kind: "bank" })).body;
    const b = { accountId: bank.id, kind: "EXPENSE", date: "2027-01-02", amount: R(500), clientId: "c-123456789" };
    expect((await t.call("POST", "/transactions", b)).status).toBe(201);
    const again = await t.call("POST", "/transactions", b);
    expect(again.body.duplicate).toBe(true);
    expect((await t.call("GET", "/transactions?month=2027-01")).body).toHaveLength(1);
  });
});

describe("export", () => {
  it("exports everything with sensitive fields decrypted", async () => {
    await t.call("POST", "/debts", { name: "Loan", category: "OTHER", outstandingPrincipal: 100, accountNumber: "ABC123" });
    await t.call("POST", "/policies", { name: "P", provider: "X", category: "OTHER", policyNumber: "PN1", nominee: "N1" });
    const r = await t.call("GET", "/export");
    expect(r.headers["content-disposition"]).toMatch(/attachment/);
    expect(r.body.debts[0].accountNumber).toBe("ABC123");
    expect(r.body.insurancePolicies[0]).toMatchObject({ policyNumber: "PN1", nominee: "N1" });
    expect(r.body.moneyUnit).toBe("paise");
  });
});

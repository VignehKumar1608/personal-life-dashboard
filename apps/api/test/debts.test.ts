import { beforeEach, describe, expect, it } from "vitest";
import { setup } from "./helpers.js";

type T = Awaited<ReturnType<typeof setup>>;
let t: T;
beforeEach(async () => {
  t = await setup();
  await t.login();
});

const loan = {
  name: "Sample personal loan", category: "PERSONAL_LOAN", lender: "Sample Bank",
  originalPrincipal: 50_000_000, outstandingPrincipal: 50_000_000, annualRatePct: 12,
  emiAmount: 1_112_222, emiDueDay: 5, tenureMonths: 60, accountNumber: "ACC-000012345678",
};

describe("debts", () => {
  it("creates a debt, encrypts the account number and masks it", async () => {
    const r = await t.call("POST", "/debts", loan);
    expect(r.status).toBe(201);
    expect(r.body.accountNumberMasked).toBe("••••5678");
    expect(JSON.stringify(r.body)).not.toContain("000012345678");
    const row = await t.prisma.debt.findUniqueOrThrow({ where: { id: r.body.id } });
    expect(Buffer.from(row.accountNumberEnc!).toString("utf8")).not.toContain("12345678");
    const reveal = await t.call("GET", `/debts/${r.body.id}/account-number`);
    expect(reveal.body.accountNumber).toBe("ACC-000012345678");
    expect(await t.prisma.auditLog.count({ where: { action: "reveal" } })).toBe(1);
  });

  it("accepts partial information for informal debts", async () => {
    const r = await t.call("POST", "/debts", { name: "Family borrowing", category: "FAMILY_BORROWING", outstandingPrincipal: 10_000_000, repaymentKind: "instalment" });
    expect(r.status).toBe(201);
    expect(r.body.annualRatePct).toBeNull();
  });

  it("counts a payment on an interest-free instalment debt as principal", async () => {
    const { body: d } = await t.call("POST", "/debts", { name: "Marriage debt", category: "FAMILY_BORROWING", outstandingPrincipal: 2_700_000, repaymentKind: "instalment", emiAmount: 900_000 });
    const p = await t.call("POST", `/debts/${d.id}/payments`, { kind: "EMI", paidDate: "2026-12-03", amount: 900_000 });
    expect(p.status).toBe(201);
    expect(p.body.principal).toBe(900_000);
    expect(((await t.call("GET", `/debts/${d.id}`)).body as { outstandingPrincipal: number }).outstandingPrincipal).toBe(1_800_000);
  });

  it("rejects invalid input", async () => {
    expect((await t.call("POST", "/debts", { ...loan, outstandingPrincipal: -1 })).status).toBe(400);
    expect((await t.call("POST", "/debts", { ...loan, outstandingPrincipal: 10.5 })).status).toBe(400);
  });

  it("returns a repayment schedule and warns about floating rates", async () => {
    const { body } = await t.call("POST", "/debts", { ...loan, rateType: "FLOATING" });
    const s = await t.call("GET", `/debts/${body.id}/schedule`);
    expect(s.status).toBe(200);
    expect(s.body.rows[0].month).toBe("2027-01");
    expect(s.body.completionMonth).not.toBeNull();
    expect(s.body.floatingRateNote).toMatch(/Floating/);
  });

  it("starts the schedule next month once this month's EMI is recorded", async () => {
    const { body } = await t.call("POST", "/debts", loan);
    await t.call("POST", `/debts/${body.id}/payments`, { kind: "EMI", paidDate: "2027-01-05", amount: 1_112_222 });
    expect((await t.call("GET", `/debts/${body.id}/schedule`)).body.rows[0].month).toBe("2027-02");
  });

  it("records rate history when the rate changes", async () => {
    const { body } = await t.call("POST", "/debts", loan);
    await t.call("PATCH", `/debts/${body.id}`, { annualRatePct: 10.5 });
    const h = await t.prisma.debtRateChange.findMany({ where: { debtId: body.id } });
    expect(h.map((x) => x.annualRatePct.toNumber())).toEqual([10.5]);
  });

  it("creates monthly EMI reminders 3 days before and on the due day", async () => {
    const { body } = await t.call("POST", "/debts", loan);
    const occ = await t.prisma.reminderOccurrence.findMany({ orderBy: { fireAt: "asc" } });
    expect(occ.length).toBeGreaterThan(4);
    // Today is 10 Jan 2027; the first due date ahead is 5 Feb (fires 2 Feb and 5 Feb at 09:00 IST).
    expect(occ[0]!.fireAt.toISOString()).toBe("2027-02-02T03:30:00.000Z");
    expect(occ[1]!.fireAt.toISOString()).toBe("2027-02-05T03:30:00.000Z");
    await t.call("POST", `/debts/${body.id}/close`);
    expect(await t.prisma.reminderOccurrence.count({ where: { status: "SCHEDULED" } })).toBe(0);
  });
});

describe("debt payments", () => {
  it("splits an EMI into interest and principal and reduces the balance", async () => {
    const { body: d } = await t.call("POST", "/debts", loan);
    const p = await t.call("POST", `/debts/${d.id}/payments`, { kind: "EMI", paidDate: "2027-01-05", amount: 1_112_222 });
    expect(p.status).toBe(201);
    expect(p.body.interest).toBe(500_000);
    expect(p.body.principal).toBe(612_222);
    const after = await t.call("GET", `/debts/${d.id}`);
    expect(after.body.outstandingPrincipal).toBe(50_000_000 - 612_222);
  });

  it("never counts the same payment twice", async () => {
    const { body: d } = await t.call("POST", "/debts", loan);
    const pay = { kind: "EMI", paidDate: "2027-01-05", amount: 1_112_222 };
    expect((await t.call("POST", `/debts/${d.id}/payments`, pay)).status).toBe(201);
    const dup = await t.call("POST", `/debts/${d.id}/payments`, pay);
    expect(dup.status).toBe(409);
    const ref = { kind: "EMI", paidDate: "2027-02-05", amount: 1_112_222, externalRef: "UTR99" };
    await t.call("POST", `/debts/${d.id}/payments`, ref);
    expect((await t.call("POST", `/debts/${d.id}/payments`, { ...ref, paidDate: "2027-02-06", externalRef: "utr99 " })).status).toBe(409);
    const pays = (await t.call("GET", `/debts/${d.id}/payments`)).body as { principal: number }[];
    expect(pays).toHaveLength(2);
    const repaid = pays.reduce((a, x) => a + x.principal, 0);
    expect((await t.call("GET", `/debts/${d.id}`)).body.outstandingPrincipal).toBe(50_000_000 - repaid);
  });

  it("corrects a payment without double counting and keeps history", async () => {
    const { body: d } = await t.call("POST", "/debts", loan);
    const { body: p } = await t.call("POST", `/debts/${d.id}/payments`, { kind: "PREPAYMENT", paidDate: "2027-01-07", amount: 1_000_000 });
    const c = await t.call("POST", `/payments/${p.id}/correct`, { kind: "PREPAYMENT", paidDate: "2027-01-07", amount: 2_000_000 });
    expect(c.status).toBe(200);
    expect(c.body.supersedesId).toBe(p.id);
    expect((await t.call("GET", `/debts/${d.id}`)).body.outstandingPrincipal).toBe(48_000_000);
    expect((await t.call("GET", `/debts/${d.id}/payments`)).body).toHaveLength(1);
    expect(await t.prisma.debtPayment.count()).toBe(2);
  });

  it("deleting a payment restores the balance", async () => {
    const { body: d } = await t.call("POST", "/debts", loan);
    const { body: p } = await t.call("POST", `/debts/${d.id}/payments`, { kind: "PREPAYMENT", paidDate: "2027-01-07", amount: 1_000_000 });
    expect((await t.call("DELETE", `/payments/${p.id}`)).status).toBe(204);
    expect((await t.call("GET", `/debts/${d.id}`)).body.outstandingPrincipal).toBe(50_000_000);
  });

  it("pending payments only reduce the balance once marked paid", async () => {
    const { body: d } = await t.call("POST", "/debts", loan);
    const { body: p } = await t.call("POST", `/debts/${d.id}/payments`, { kind: "PREPAYMENT", dueDate: "2027-01-20", amount: 1_000_000, status: "PENDING" });
    expect((await t.call("GET", `/debts/${d.id}`)).body.outstandingPrincipal).toBe(50_000_000);
    await t.call("POST", `/payments/${p.id}/mark-paid`, { paidDate: "2027-01-20" });
    expect((await t.call("GET", `/debts/${d.id}`)).body.outstandingPrincipal).toBe(49_000_000);
  });

  it("rejects a split that does not add up", async () => {
    const { body: d } = await t.call("POST", "/debts", loan);
    const r = await t.call("POST", `/debts/${d.id}/payments`, { kind: "EMI", paidDate: "2027-01-05", amount: 1_000, principal: 600, interest: 600 });
    expect(r.status).toBe(400);
  });
});

import { beforeEach, describe, expect, it } from "vitest";
import { createDebt, DebtInput } from "../src/routes/debts.js";
import { setup } from "./helpers.js";

type T = Awaited<ReturnType<typeof setup>>;
let t: T;
beforeEach(async () => {
  t = await setup();
});

describe("createDebt (used by debts:import)", () => {
  it("creates a staged loan with its release plan", async () => {
    const input = DebtInput.parse({
      name: "Sample housing loan", category: "HOME_LOAN", repaymentKind: "staged", outstandingPrincipal: 0,
      sanctionedAmount: 100_000_00, annualRatePct: 10, tenureMonths: 240, emiStartDate: "2027-11-01",
      disbursements: [{ month: "2027-04", cumulativePct: 20, confirmed: true }, { month: "2027-06", cumulativePct: 100 }],
    });
    const d = await createDebt(t.ctx, input);
    const rows = await t.prisma.debtDisbursement.findMany({ where: { debtId: d.id }, orderBy: { month: "asc" } });
    expect(rows.map((r) => [r.cumulativePct.toString(), r.confirmed])).toEqual([["20", true], ["100", false]]);
    expect((await t.prisma.debt.findUniqueOrThrow({ where: { id: d.id } })).sanctionedAmount).toBe(100_000_00n);
  });

  it("rejects amounts that are not whole paise", () => {
    expect(() => DebtInput.parse({ name: "Bad", category: "OTHER", outstandingPrincipal: 10.5 })).toThrow();
  });
});

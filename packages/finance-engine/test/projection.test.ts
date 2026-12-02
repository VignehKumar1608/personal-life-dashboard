// Synthetic sample household; not real data.
import { describe, expect, it } from "vitest";
import { calculateEmi, projectCashFlow, rateAt, rupees, type ProjectionInput } from "../src/index.js";

const base: ProjectionInput = {
  startMonth: "2030-01",
  months: 12,
  openingCash: rupees(20_000),
  incomes: [{ name: "Salary", amount: rupees(80_000) }],
  expenses: [{ name: "Household", amount: rupees(20_000) }, { name: "Insurance set-aside", amount: rupees(1_000), from: "2030-03" }],
  oneOffs: [{ month: "2030-02", name: "Car service", amount: -rupees(8_000) }],
  minReserve: rupees(10_000),
  debts: [],
};

const get = (r: ReturnType<typeof projectCashFlow>, m: string) => r.months.find((x) => x.month === m)!;

describe("projectCashFlow", () => {
  it("tracks income, expenses, one-offs and cash", () => {
    const r = projectCashFlow(base);
    expect(get(r, "2030-01").surplus).toBe(rupees(60_000));
    expect(get(r, "2030-02").cashEnd).toBe(rupees(20_000 + 60_000 * 2 - 8_000));
    expect(get(r, "2030-03").expenses).toBe(rupees(21_000));
  });

  it("instalment debts stop after their end month", () => {
    const r = projectCashFlow({ ...base, debts: [{ kind: "instalment", id: "fam", name: "Family loan", instalment: rupees(5_000), endMonth: "2030-03" }] });
    expect(get(r, "2030-03").debtPayments).toBe(rupees(5_000));
    expect(get(r, "2030-04").debtPayments).toBe(0);
  });

  it("others' share and an external settlement do not touch your cash", () => {
    const r = projectCashFlow({ ...base, debts: [{
      kind: "interest_only", id: "pvt", name: "Private loan", balance: rupees(300_000), rates: [{ from: "2030-01", annualRatePct: 24 }],
      othersPayMonthly: rupees(4_000), settlements: [{ month: "2030-02", amount: "full", fromCash: false }],
    }] });
    expect(get(r, "2030-01").debtPayments).toBe(rupees(2_000)); // 6,000 interest - 4,000 paid by others
    expect(get(r, "2030-02").debts[0]!.closed).toBe(true);
    expect(get(r, "2030-03").debtPayments).toBe(0);
  });

  it("settling from cash shows as a one-off outflow", () => {
    const r = projectCashFlow({ ...base, debts: [{
      kind: "interest_only", id: "pvt", name: "Private loan", balance: rupees(50_000), rates: [{ from: "2030-01", annualRatePct: 12 }],
      settlements: [{ month: "2030-04", amount: rupees(20_000), fromCash: true }],
    }] });
    expect(get(r, "2030-04").oneOffs).toBe(-rupees(20_000));
    expect(get(r, "2030-05").debtPayments).toBe(rupees(300)); // 1% of the remaining 30,000
  });

  it("bullet loans accrue simple interest and charge it on the due month", () => {
    const r = projectCashFlow({ ...base, debts: [{
      kind: "bullet", id: "gold", name: "Gold loan", balance: rupees(100_000), rates: [{ from: "2030-01", annualRatePct: 12 }],
      accruedInterest: rupees(2_000), interestDueMonths: ["2030-06"], maturityMonth: "2030-12",
    }] });
    expect(get(r, "2030-05").oneOffs).toBe(0);
    expect(get(r, "2030-06").oneOffs).toBe(-rupees(2_000 + 6 * 1_000));
    expect(get(r, "2030-12").oneOffs).toBe(-rupees(100_000 + 6 * 1_000));
    expect(get(r, "2030-12").debts[0]!.closed).toBe(true);
  });

  it("staged loans charge pre-EMI interest on the released amount, then a full EMI", () => {
    const r = projectCashFlow({ ...base, debts: [{
      kind: "staged", id: "home", name: "Home loan", sanctioned: rupees(1_200_000), rates: [{ from: "2030-01", annualRatePct: 12 }],
      disbursements: [{ month: "2030-02", cumulativePct: 50 }, { month: "2030-05", cumulativePct: 100 }],
      emiStartMonth: "2030-08", tenureMonths: 120,
    }] });
    expect(get(r, "2030-01").debtPayments).toBe(0);
    expect(get(r, "2030-02").debtPayments).toBe(rupees(6_000));
    expect(get(r, "2030-05").debtPayments).toBe(rupees(12_000));
    expect(get(r, "2030-08").debtPayments).toBe(calculateEmi(rupees(1_200_000), 12, 120));
  });

  it("recomputes EMI when a floating rate changes", () => {
    const debt = { kind: "emi" as const, id: "land", name: "Land loan", balance: rupees(1_000_000), emi: calculateEmi(rupees(1_000_000), 12, 120),
      tenureMonthsLeft: 120, rates: [{ from: "2030-01", annualRatePct: 12 }, { from: "2030-07", annualRatePct: 9 }] };
    const r = projectCashFlow({ ...base, debts: [debt] });
    expect(get(r, "2030-07").debtPayments).toBeLessThan(get(r, "2030-06").debtPayments);
    expect(rateAt(debt.rates, "2030-06")).toBe(12);
  });

  it("applies yearly raises in the chosen month", () => {
    const r = projectCashFlow({ ...base, months: 24, incomes: [{ name: "Salary", amount: rupees(100_000), growthPctPerYear: 10, growthMonth: 4, growthFrom: "2030-04" }] });
    expect(get(r, "2030-03").income).toBe(rupees(100_000));
    expect(get(r, "2030-04").income).toBe(rupees(110_000));
    expect(get(r, "2031-04").income).toBe(rupees(121_000));
  });

  it("flags deficits, negative cash and low reserve", () => {
    const r = projectCashFlow({ ...base, openingCash: rupees(5_000), incomes: [{ name: "Salary", amount: rupees(18_000) }] });
    expect(r.firstDeficitMonth).toBe("2030-01");
    expect(get(r, "2030-01").flags).toEqual(["deficit", "below_reserve"]);
    expect(r.firstNegativeCashMonth).toBe("2030-02");
    expect(r.lowestCash!.month).toBe("2030-12");
  });
});

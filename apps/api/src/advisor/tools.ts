import { compareWithBaseline, requiredExtraForTarget, simulatePayoff, type PayoffResult, type Scenario, type Strategy } from "@pld/finance-engine";
import { z } from "zod";
import type { AdvisorData } from "./context.js";

/** The model works in rupees; the engine in paise. Conversion happens only here. */
const toPaise = (r: number) => Math.round(r * 100);
const toRupees = (p: number) => Math.round(p) / 100;

const rupees = z.number().finite().min(0).max(100_000_000);
const month = z.string().regex(/^\d{4}-\d{2}$/, "use YYYY-MM");
const strategy = z.enum(["avalanche", "snowball", "cashflow", "hybrid", "custom"]);
const lump = z.object({ month, amount: rupees });
const common = { extraMonthly: rupees.default(0), lumpSums: z.array(lump).max(24).default([]), customOrder: z.array(z.string()).max(50).optional() };

const CompareInput = z.object(common);
const SimulateInput = z.object({ strategy, ...common });
const TargetInput = z.object({ targetMonth: month, strategy: strategy.default("avalanche"), maxExtraMonthly: rupees.default(500_000), lumpSums: common.lumpSums, customOrder: common.customOrder });

export const TOOL_DEFS = [
  {
    name: "get_financial_snapshot",
    description: "The owner's debts (balance, interest rate, monthly payment, prepayment rules), debts left out of simulations and why, monthly income, fixed costs, savings, debt payments, current monthly surplus and emergency reserve. Call this first. All amounts are in rupees.",
    input_schema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "compare_strategies",
    description: "Run avalanche, snowball, cash-flow-first and hybrid payoff plans with the same extra monthly money and lump sums, and compare each to paying only the current schedule. Returns debt-free month, months, total interest, interest saved and payoff order. Amounts in rupees; months as YYYY-MM. Only put confirmed money in lumpSums.",
    input_schema: {
      type: "object",
      properties: {
        extraMonthly: { type: "number", description: "Extra rupees per month beyond current payments" },
        lumpSums: { type: "array", items: { type: "object", properties: { month: { type: "string" }, amount: { type: "number" } }, required: ["month", "amount"] } },
      },
    },
  },
  {
    name: "simulate_payoff",
    description: "Simulate one payoff plan in detail. strategy 'custom' needs customOrder (debt ids, first to clear first, from the snapshot).",
    input_schema: {
      type: "object",
      properties: {
        strategy: { type: "string", enum: ["avalanche", "snowball", "cashflow", "hybrid", "custom"] },
        extraMonthly: { type: "number" },
        lumpSums: { type: "array", items: { type: "object", properties: { month: { type: "string" }, amount: { type: "number" } }, required: ["month", "amount"] } },
        customOrder: { type: "array", items: { type: "string" } },
      },
      required: ["strategy"],
    },
  },
  {
    name: "required_extra_for_target",
    description: "The smallest extra monthly amount (rounded up to the next 100 rupees) that clears all simulated debts by a target month. Returns null if the maximum tried is not enough.",
    input_schema: {
      type: "object",
      properties: {
        targetMonth: { type: "string", description: "YYYY-MM" },
        strategy: { type: "string", enum: ["avalanche", "snowball", "cashflow", "hybrid", "custom"] },
        maxExtraMonthly: { type: "number" },
        lumpSums: { type: "array", items: { type: "object", properties: { month: { type: "string" }, amount: { type: "number" } }, required: ["month", "amount"] } },
        customOrder: { type: "array", items: { type: "string" } },
      },
      required: ["targetMonth"],
    },
  },
] as const;

export type ToolName = (typeof TOOL_DEFS)[number]["name"];

function summarise(r: PayoffResult) {
  return {
    debtFreeMonth: r.debtFreeMonth,
    months: r.months,
    totalInterest: toRupees(r.totalInterest),
    prepaymentCharges: toRupees(r.totalPrepaymentCharges),
    payoffOrder: r.debts.filter((d) => d.payoffMonth).sort((a, b) => a.payoffMonth!.localeCompare(b.payoffMonth!)).map((d) => ({ debt: d.name, payoffMonth: d.payoffMonth, interestPaid: toRupees(d.interestPaid) })),
    notPaidOff: r.debts.filter((d) => !d.payoffMonth).map((d) => d.name),
    warnings: r.warnings,
  };
}

function scenario(data: AdvisorData, strat: Strategy, i: { extraMonthly: number; lumpSums: { month: string; amount: number }[]; customOrder?: string[] }): Scenario {
  const known = new Set(data.debts.map((d) => d.id));
  const bad = (i.customOrder ?? []).filter((id) => !known.has(id));
  if (bad.length) throw new Error(`Unknown debt ids in customOrder: ${bad.join(", ")}`);
  return {
    strategy: strat, startMonth: data.month, extraMonthly: toPaise(i.extraMonthly), rollover: true, maxMonths: 480,
    lumpSums: i.lumpSums.map((l) => ({ month: l.month, amount: toPaise(l.amount) })), customOrder: i.customOrder,
  };
}

function affordability(data: AdvisorData, extra: number) {
  const notes: string[] = [];
  const surplus = toRupees(data.monthly.surplus);
  if (extra > Math.max(0, surplus)) {
    notes.push(`Extra ${extra} a month is more than the current monthly surplus of ${surplus}. It would need lower expenses or use of reserves.`);
  }
  if (data.cash.minReserve === null) notes.push("No minimum emergency reserve is set, so reserve safety cannot be checked.");
  return notes;
}

const engineDebts = (data: AdvisorData) => data.debts.map(({ category: _c, rateType: _r, othersPayMonthly: _o, ...d }) => d);

/** Executes one tool call against the engine. Throws on invalid input; the caller reports that to the model. */
export function runTool(name: string, rawInput: unknown, data: AdvisorData): unknown {
  switch (name) {
    case "get_financial_snapshot":
      return {
        asOf: data.today,
        debts: data.debts.map((d) => ({
          id: d.id, name: d.name, category: d.category, rateType: d.rateType, balance: toRupees(d.balance), annualRatePct: d.annualRatePct,
          monthlyPayment: toRupees(d.minPayment), paidByOthersMonthly: toRupees(d.othersPayMonthly), prepaymentChargePct: d.prepaymentChargePct ?? 0,
          prepaymentLocked: d.noPrepayment ?? false,
        })),
        leftOut: data.excluded,
        monthly: Object.fromEntries(Object.entries(data.monthly).map(([k, v]) => [k, toRupees(v)])),
        emergency: { cashNow: data.cash.opening === null ? null : toRupees(data.cash.opening), minimumReserve: data.cash.minReserve === null ? null : toRupees(data.cash.minReserve) },
        notes: [
          "Floating-rate debts can change rate; do not treat them as fixed.",
          "Monthly payments include any share paid by others; freed-up payments are assumed to roll into the extra pool.",
        ],
      };
    case "compare_strategies": {
      const i = CompareInput.parse(rawInput ?? {});
      if (!data.debts.length) throw new Error("No debts have both a rate and a monthly payment.");
      const rows = (["avalanche", "snowball", "cashflow", "hybrid"] as const).map((s) => {
        const c = compareWithBaseline(engineDebts(data), scenario(data, s, i));
        return { strategy: s, ...summarise(c.scenario), interestSaved: toRupees(c.interestSaved), monthsSaved: c.monthsSaved };
      });
      const base = compareWithBaseline(engineDebts(data), scenario(data, "avalanche", { extraMonthly: 0, lumpSums: [] })).baseline;
      return { extraMonthly: i.extraMonthly, currentSchedule: summarise(base), strategies: rows, notes: affordability(data, i.extraMonthly) };
    }
    case "simulate_payoff": {
      const i = SimulateInput.parse(rawInput);
      const c = compareWithBaseline(engineDebts(data), scenario(data, i.strategy, i));
      return { strategy: i.strategy, ...summarise(c.scenario), interestSaved: toRupees(c.interestSaved), monthsSaved: c.monthsSaved, notes: affordability(data, i.extraMonthly) };
    }
    case "required_extra_for_target": {
      const i = TargetInput.parse(rawInput);
      const base = scenario(data, i.strategy, { extraMonthly: 0, lumpSums: i.lumpSums, customOrder: i.customOrder });
      const { extraMonthly: _x, ...rest } = base;
      const p = requiredExtraForTarget(engineDebts(data), rest, i.targetMonth, toPaise(i.maxExtraMonthly));
      const extra = p === null ? null : toRupees(p);
      return {
        targetMonth: i.targetMonth, strategy: i.strategy, requiredExtraMonthly: extra,
        notes: extra === null ? [`Even ${i.maxExtraMonthly} extra a month does not clear the debts by then.`] : affordability(data, extra),
        check: extra === null ? null : summarise(simulatePayoff(engineDebts(data), { ...base, extraMonthly: toPaise(extra) })),
      };
    }
    default:
      throw new Error(`Unknown tool ${name}`);
  }
}

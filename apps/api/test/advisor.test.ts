import { describe, expect, it } from "vitest";
import type { LlmClient } from "../src/advisor/advisor.js";
import { SYSTEM_PROMPT } from "../src/advisor/advisor.js";
import { setup } from "./helpers.js";

const R = (r: number) => r * 100;

async function seed(t: Awaited<ReturnType<typeof setup>>) {
  await t.login();
  await t.call("POST", "/recurring", { name: "Salary", kind: "INCOME", amount: R(90000), rrule: "FREQ=MONTHLY", startDate: "2026-01-01" });
  await t.call("POST", "/recurring", { name: "Household", kind: "EXPENSE", amount: R(30000), rrule: "FREQ=MONTHLY", startDate: "2026-01-01" });
  const a = await t.call("POST", "/debts", { name: "Card A", category: "PERSONAL_LOAN", lender: "Secret Bank", outstandingPrincipal: R(100000), annualRatePct: 24, emiAmount: R(6000), accountNumber: "ACC-99998888" });
  const b = await t.call("POST", "/debts", { name: "Loan B", category: "PERSONAL_LOAN", outstandingPrincipal: R(300000), annualRatePct: 10, emiAmount: R(12000) });
  await t.call("POST", "/debts", { name: "No rate", category: "OTHER", outstandingPrincipal: R(50000) });
  return { a: a.body.id as string, b: b.body.id as string };
}

/** A scripted model: each entry is the content blocks of one reply. */
function scripted(replies: unknown[][]): LlmClient & { calls: Record<string, unknown>[] } {
  const calls: Record<string, unknown>[] = [];
  let i = 0;
  return {
    calls,
    messages: {
      async create(params) {
        calls.push(JSON.parse(JSON.stringify(params)));
        const content = replies[Math.min(i++, replies.length - 1)]!;
        return { id: "m", type: "message", role: "assistant", model: "x", content, stop_reason: "tool_use", stop_sequence: null, usage: { input_tokens: 0, output_tokens: 0 } } as never;
      },
    },
  };
}
const use = (id: string, name: string, input: unknown = {}) => ({ type: "tool_use", id, name, input });
const REC = { title: "Clear Card A first", summary: "Pay extra on Card A.", steps: [{ action: "Add 5,000 a month to Card A", detail: "Saves interest" }], assumptions: ["Rates stay as entered"], risks: ["Floating rate may change"] };

describe("advisor", () => {
  it("compares strategies without AI and leaves out debts with missing data", async () => {
    const t = await setup();
    const { a } = await seed(t);
    const r = await t.call("POST", "/advisor/compare", { extraMonthly: 5000 });
    expect(r.status).toBe(200);
    const rows = r.body.result.strategies as { strategy: string; interestSaved: number; payoffOrder: { debt: string }[] }[];
    expect(rows.map((x) => x.strategy)).toEqual(["avalanche", "snowball", "cashflow", "hybrid"]);
    expect(rows[0]!.payoffOrder[0]!.debt).toBe("Card A"); // highest rate first
    expect(rows[0]!.interestSaved).toBeGreaterThan(0);
    expect(r.body.data.leftOut).toEqual([{ name: "No rate", reason: "interest rate is missing" }]);
    expect(r.body.result.notes).toEqual(expect.arrayContaining([expect.stringContaining("No minimum emergency reserve")]));
    expect(a).toBeTruthy();
  });

  it("warns when the extra amount is more than the surplus", async () => {
    const t = await setup();
    await seed(t);
    // Surplus: 90,000 - 30,000 - 18,000 payments = 42,000.
    const r = await t.call("POST", "/advisor/compare", { extraMonthly: 60000 });
    expect(JSON.stringify(r.body.result.notes)).toContain("more than the current monthly surplus");
  });

  it("is unavailable without an API key but status says so", async () => {
    const t = await setup();
    await seed(t);
    expect((await t.call("GET", "/advisor/status")).body.aiEnabled).toBe(false);
    expect((await t.call("POST", "/advisor/ask", { question: "Which debt first?" })).status).toBe(503);
  });

  it("runs tools, saves a draft with its trace, and never sends account numbers or lenders", async () => {
    const llm = scripted([
      [use("t1", "get_financial_snapshot")],
      [use("t2", "compare_strategies", { extraMonthly: 5000 })],
      [use("t3", "submit_recommendation", REC)],
    ]);
    const t = await setup({ llm });
    await seed(t);
    const r = await t.call("POST", "/advisor/ask", { question: "Which debt should I close first?" });
    expect(r.status).toBe(201);
    expect(r.body.status).toBe("DRAFT");
    expect(r.body.title).toBe("Clear Card A first");
    expect(r.body.toolTrace.map((x: { tool: string }) => x.tool)).toEqual(["get_financial_snapshot", "compare_strategies"]);
    expect(r.body.disclaimer).toContain("not professional financial advice");
    const sent = JSON.stringify(llm.calls);
    expect(sent).not.toContain("ACC-99998888");
    expect(sent).not.toContain("Secret Bank");
    expect(llm.calls[0]!.system).toBe(SYSTEM_PROMPT);
    // Tool results (engine figures) are what the model saw on the next turn.
    expect(sent).toContain("Card A");
  });

  it("reports bad tool input back to the model and keeps going", async () => {
    const llm = scripted([[use("t1", "simulate_payoff", { strategy: "avalanche", extraMonthly: -5 })], [use("t2", "submit_recommendation", REC)]]);
    const t = await setup({ llm });
    await seed(t);
    const r = await t.call("POST", "/advisor/ask", { question: "How much extra can I pay?" });
    expect(r.status).toBe(201);
    expect(r.body.toolTrace[0].error).toContain("extraMonthly");
    const second = JSON.stringify(llm.calls[1]!.messages);
    expect(second).toContain("is_error");
  });

  it("rejects a custom order with unknown debt ids", async () => {
    const llm = scripted([[use("t1", "simulate_payoff", { strategy: "custom", customOrder: ["nope"] })], [use("t2", "submit_recommendation", REC)]]);
    const t = await setup({ llm });
    await seed(t);
    const r = await t.call("POST", "/advisor/ask", { question: "Custom order please" });
    expect(r.body.toolTrace[0].error).toContain("Unknown debt ids");
  });

  it("fails cleanly when the model never submits", async () => {
    const llm = scripted([[{ type: "text", text: "Hmm" }]]);
    const t = await setup({ llm });
    await seed(t);
    const r = await t.call("POST", "/advisor/ask", { question: "Anything?" });
    expect(r.status).toBe(502);
    expect(await t.prisma.advisorRecommendation.count()).toBe(0);
  });

  it("confirms or dismisses a draft once, and audits it", async () => {
    const llm = scripted([[use("t1", "submit_recommendation", REC)]]);
    const t = await setup({ llm });
    await seed(t);
    const rec = (await t.call("POST", "/advisor/ask", { question: "Which debt first?" })).body;
    const ok = await t.call("POST", `/advisor/recommendations/${rec.id}/confirm`, { note: "Will do" });
    expect(ok.body.status).toBe("CONFIRMED");
    expect((await t.call("POST", `/advisor/recommendations/${rec.id}/dismiss`)).status).toBe(409);
    expect(await t.prisma.auditLog.count({ where: { action: "confirm", entity: "advisorRecommendation" } })).toBe(1);
    expect((await t.call("GET", "/advisor/recommendations")).body).toHaveLength(1);
  });

  it("requires sign-in", async () => {
    const t = await setup();
    expect((await t.call("GET", "/advisor/status")).status).toBe(401);
  });
});

describe("advisor units", () => {
  it("gives the model rupees, not paise", async () => {
    const llm = scripted([[use("t1", "get_financial_snapshot")], [use("t2", "submit_recommendation", REC)]]);
    const t = await setup({ llm });
    await seed(t);
    await t.call("POST", "/advisor/ask", { question: "Snapshot please" });
    const snap = (await t.prisma.advisorRecommendation.findFirstOrThrow()).toolTrace as { output: { monthly: { surplus: number; income: number }; debts: { balance: number }[] } }[];
    expect(snap[0]!.output.monthly.income).toBe(90000);
    expect(snap[0]!.output.monthly.surplus).toBe(42000);
    expect(snap[0]!.output.debts[0]!.balance).toBe(100000);
  });
});

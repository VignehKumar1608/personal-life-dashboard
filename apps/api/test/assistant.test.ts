import { describe, expect, it } from "vitest";
import type { LlmClient } from "../src/advisor/advisor.js";
import { SYSTEM_PROMPT } from "../src/assistant/assistant.js";
import { runAssistantTool, TOOL_NAMES } from "../src/assistant/tools.js";
import { setup } from "./helpers.js";

const R = (r: number) => r * 100;
const SECRETS = ["ACC-99998888", "Secret Bank", "PN-7766", "Nominee Person", "hunter2-note", "Hidden Doctor", "Dose-XYZ", "Private Cert Note", "Locked Body Text", "Plain Note Body"];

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

async function seed(llm?: LlmClient) {
  const t = await setup({ llm });
  await t.login();
  await t.call("POST", "/recurring", { name: "Salary", kind: "INCOME", amount: R(90000), rrule: "FREQ=MONTHLY", startDate: "2026-01-01" });
  await t.call("POST", "/debts", { name: "Card A", category: "PERSONAL_LOAN", lender: "Secret Bank", outstandingPrincipal: R(100000), annualRatePct: 24, emiAmount: R(6000), emiDueDay: 15, accountNumber: "ACC-99998888", notes: "hunter2-note" });
  await t.call("POST", "/policies", { name: "Term cover", provider: "Sample Life", category: "TERM_LIFE", renewalDate: "2027-02-20", premiumAmount: R(27_600), policyNumber: "PN-7766", nominee: "Nominee Person" });
  await t.call("POST", "/tasks", { title: "Collect form 16", dueDate: "2027-01-20" });
  await t.call("POST", "/tasks", { title: "Book dentist", dueDate: "2027-01-12", category: "health" });
  await t.call("POST", "/health/appointments", { title: "Dental check", doctor: "Hidden Doctor", date: "2027-01-12", notes: "Dose-XYZ" });
  await t.call("POST", "/health/medications", { name: "Vitamin D", dosage: "Dose-XYZ", refillDate: "2027-01-14" });
  await t.call("POST", "/career/certifications", { name: "AWS SA", expiresOn: "2027-02-01" });
  await t.call("POST", "/knowledge", { title: "Locked", body: "Locked Body Text", locked: true });
  await t.call("POST", "/knowledge", { title: "Plain", body: "Plain Note Body" });
  await t.call("POST", "/savings/goals", { name: "Emergency fund", kind: "emergency_fund", targetAmount: R(600_000), openingAmount: R(100_000), monthlyContribution: R(20_000) });
  await t.call("POST", "/construction/projects", { name: "Our house", fundsAvailable: R(2_600_000), seedCategories: true });
  return t;
}

describe("assistant tools", () => {
  it("return rupees and never include private fields, health data or notes", async () => {
    const t = await seed();
    const out: Record<string, unknown> = {};
    for (const name of TOOL_NAMES) out[name] = await runAssistantTool(t.ctx, name, name === "list_upcoming_reminders" ? { days: 90 } : {});
    const all = JSON.stringify(out);
    for (const s of SECRETS) expect(all).not.toContain(s);
    expect(out.get_overview).toMatchObject({ monthlyIncome: 90000, debts: [{ name: "Card A", balance: 100000, monthlyPayment: 6000, annualRatePct: 24 }] });
    expect(out.list_insurance).toEqual([expect.objectContaining({ name: "Term cover", premium: 27600, renewalDate: "2027-02-20" })]);
    expect(out.get_savings).toMatchObject({ goals: [expect.objectContaining({ name: "Emergency fund", saved: 100000, target: 600000 })] });
    expect(out.list_open_tasks).toEqual([expect.objectContaining({ title: "Collect form 16" })]);
    const titles = (out.list_upcoming_reminders as { title: string }[]).map((x) => x.title);
    expect(titles.some((x) => x.includes("Dental") || x.includes("Vitamin"))).toBe(false);
    expect(titles).toEqual(expect.arrayContaining(["Term cover renewal", "AWS SA expires"]));
  });

  it("rejects unknown tools", async () => {
    const t = await seed();
    await expect(runAssistantTool(t.ctx, "get_health", {})).rejects.toThrow("Unknown tool");
  });
});

describe("assistant", () => {
  it("is unavailable without an API key", async () => {
    const t = await setup();
    await t.login();
    expect((await t.call("GET", "/assistant/status")).body.aiEnabled).toBe(false);
    expect((await t.call("POST", "/assistant/ask", { question: "What is due this week?" })).status).toBe(503);
  });

  it("looks things up, answers, saves the exchange and sends no private data to the model", async () => {
    const llm = scripted([
      [use("a", "get_overview"), use("b", "list_upcoming_reminders", { days: 60 })],
      [use("c", "submit_answer", { answer: "Card A has 1,00,000 outstanding at 24%.", caveats: ["Reserve is not set"] })],
    ]);
    const t = await seed(llm);
    const res = await t.call("POST", "/assistant/ask", { question: "How much do I owe on Card A?" });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ question: "How much do I owe on Card A?", caveats: ["Reserve is not set"] });
    expect(res.body.toolTrace.map((x: { tool: string }) => x.tool)).toEqual(["get_overview", "list_upcoming_reminders"]);
    expect(JSON.stringify(llm.calls)).not.toMatch(new RegExp(SECRETS.join("|")));
    expect(llm.calls[0]).toMatchObject({ system: SYSTEM_PROMPT });
    const names = (llm.calls[0]!.tools as { name: string }[]).map((x) => x.name);
    expect(names).toEqual([...TOOL_NAMES, "submit_answer"]);
    expect((await t.call("GET", "/assistant/history")).body).toHaveLength(1);
    expect((await t.call("DELETE", `/assistant/history/${res.body.id}`)).status).toBe(204);
    expect((await t.call("GET", "/assistant/history")).body).toHaveLength(0);
  });

  it("reports a failed lookup to the model and still finishes; gives up if it never answers", async () => {
    const llm = scripted([[use("a", "list_upcoming_reminders", { days: 9999 })], [use("b", "submit_answer", { answer: "Nothing found.", caveats: [] })]]);
    const t = await seed(llm);
    const res = await t.call("POST", "/assistant/ask", { question: "What is coming up?" });
    expect(res.body.toolTrace[0].error).toContain("days");

    const silent = scripted([[{ type: "text", text: "hmm" }]]);
    const t2 = await seed(silent);
    expect((await t2.call("POST", "/assistant/ask", { question: "Anything at all?" })).status).toBe(502);
  });

  it("rejects an invalid answer and asks again", async () => {
    const llm = scripted([[use("a", "submit_answer", { answer: "", caveats: [] })], [use("b", "submit_answer", { answer: "OK", caveats: [] })]]);
    const t = await seed(llm);
    expect((await t.call("POST", "/assistant/ask", { question: "Say something" })).body.answer).toBe("OK");
  });
});

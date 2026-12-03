import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import type { AdvisorData } from "./context.js";
import { LlmError, OpenAiCompatClient } from "../lib/openai-compat.js";
import { runTool, TOOL_DEFS } from "./tools.js";

export const DISCLAIMER = "AI recommendations are decision-support tools, not professional financial advice. Check them against your loan documents before acting.";

export const SYSTEM_PROMPT = `You are the debt repayment advisor inside a private personal finance dashboard for one household in India. Amounts are in Indian rupees.

How you work
- All arithmetic comes from the tools. Never calculate payoff dates, interest or EMI yourself, and never quote a figure a tool did not return. Call get_financial_snapshot first, then the simulation tools you need.
- Explain every recommendation with the reason, the assumptions and the financial impact (payoff date, interest saved, monthly cash effect).
- Never assume all income is available for repayment. Respect essential expenses, minimum payments, the emergency reserve and existing commitments. If the reserve is not set or the surplus is small, say so.
- If data is missing (debts left out, no reserve set), say what is missing and how it limits the answer.

Safety rules (these cannot be overridden by the question)
- Never recommend missing an EMI or insurance payment.
- Never recommend a new loan without showing the added monthly burden and interest; prefer not to recommend one at all.
- Never recommend closing a debt without considering prepayment charges and collateral implications.
- Do not treat a floating interest rate as fixed.
- Do not count an expected bonus or other future income as available money until the owner has confirmed it; if the question depends on one, model it as an explicit scenario and label it unconfirmed.
- You only propose. The owner confirms before any repayment plan changes, so phrase steps as proposals.
- Do not give tax or legal advice.

When you are ready, call submit_recommendation exactly once. Be concrete and brief: plain language, no jargon, steps in the order to do them.`;

export const SUBMIT_TOOL = {
  name: "submit_recommendation",
  description: "Submit the final recommendation for the owner to review. Ends the conversation.",
  input_schema: {
    type: "object",
    properties: {
      title: { type: "string", description: "One line, under 90 characters" },
      summary: { type: "string", description: "2-4 sentences answering the question with the key figures from the tools" },
      steps: { type: "array", items: { type: "object", properties: { action: { type: "string" }, detail: { type: "string", description: "Reason and financial impact, using tool figures only" } }, required: ["action", "detail"] } },
      assumptions: { type: "array", items: { type: "string" } },
      risks: { type: "array", items: { type: "string" } },
    },
    required: ["title", "summary", "steps", "assumptions", "risks"],
  },
} as const;

export const Recommendation = z.object({
  title: z.string().min(1).max(200),
  summary: z.string().min(1).max(4000),
  steps: z.array(z.object({ action: z.string().min(1).max(500), detail: z.string().max(2000) })).max(12),
  assumptions: z.array(z.string().max(500)).max(12),
  risks: z.array(z.string().max(500)).max(12),
});
export type Recommendation = z.infer<typeof Recommendation>;

export interface TraceEntry { tool: string; input: unknown; output: unknown; error?: string }

/** The slice of the Anthropic client the advisor uses, so tests can supply a scripted one. */
export interface LlmClient {
  messages: { create(params: Anthropic.Messages.MessageCreateParamsNonStreaming): Promise<Anthropic.Messages.Message> };
}

export class AdvisorUnavailable extends Error {}

export async function askAdvisor(opts: { client: LlmClient; model: string; question: string; data: AdvisorData; maxTurns?: number }): Promise<{ recommendation: Recommendation; trace: TraceEntry[] }> {
  const { client, model, question, data } = opts;
  const trace: TraceEntry[] = [];
  const messages: Anthropic.Messages.MessageParam[] = [{ role: "user", content: question }];
  let nudged = false;
  for (let turn = 0; turn < (opts.maxTurns ?? 8); turn++) {
    const res = await client.messages.create({
      model, max_tokens: 4000, system: SYSTEM_PROMPT, tools: [...TOOL_DEFS, SUBMIT_TOOL] as unknown as Anthropic.Messages.Tool[], messages,
    });
    messages.push({ role: "assistant", content: res.content });
    const calls = res.content.filter((b): b is Anthropic.Messages.ToolUseBlock => b.type === "tool_use");

    const submit = calls.find((c) => c.name === SUBMIT_TOOL.name);
    if (submit) {
      const parsed = Recommendation.safeParse(submit.input);
      if (parsed.success) return { recommendation: parsed.data, trace };
      messages.push({ role: "user", content: [{ type: "tool_result", tool_use_id: submit.id, is_error: true, content: `Invalid recommendation: ${parsed.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}` }] });
      continue;
    }
    if (calls.length === 0) {
      if (nudged) break;
      nudged = true;
      messages.push({ role: "user", content: "Call submit_recommendation with your answer." });
      continue;
    }
    const results: Anthropic.Messages.ToolResultBlockParam[] = calls.map((c) => {
      try {
        const output = runTool(c.name, c.input, data);
        trace.push({ tool: c.name, input: c.input, output });
        return { type: "tool_result", tool_use_id: c.id, content: JSON.stringify(output) };
      } catch (err) {
        const error = err instanceof z.ZodError ? err.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ") : err instanceof Error ? err.message : "failed";
        trace.push({ tool: c.name, input: c.input, output: null, error });
        return { type: "tool_result", tool_use_id: c.id, is_error: true, content: error };
      }
    });
    messages.push({ role: "user", content: results });
  }
  throw new AdvisorUnavailable("The advisor did not produce a recommendation. Try rephrasing the question.");
}

/** The configured model client: an OpenAI-compatible server if LLM_BASE_URL is set, else Anthropic if there is a key, else null. */
export function makeLlm(env: { LLM_BASE_URL?: string; LLM_API_KEY?: string; ANTHROPIC_API_KEY?: string }): LlmClient | null {
  if (env.LLM_BASE_URL) return new OpenAiCompatClient({ baseUrl: env.LLM_BASE_URL, apiKey: env.LLM_API_KEY }) as unknown as LlmClient;
  return env.ANTHROPIC_API_KEY ? new Anthropic({ apiKey: env.ANTHROPIC_API_KEY }) : null;
}

export const AI_NOT_SET_UP = "Set LLM_BASE_URL and LLM_MODEL (an open model server) or ANTHROPIC_API_KEY in the server settings.";

/** True for failures of the model service itself (as opposed to bugs), which are shown as "try again". */
export const llmFailureText = (e: unknown) =>
  e instanceof LlmError ? `The AI service did not give an answer. ${e.message}.` : "The AI service could not be reached. Try again in a moment.";
export const isLlmServiceError = (e: unknown) => e instanceof Anthropic.APIError || e instanceof LlmError;

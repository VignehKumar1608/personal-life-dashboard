import type Anthropic from "@anthropic-ai/sdk";
import { extractDocumentText } from "./doctext.js";

/** A failure talking to the model server (network, bad status, unusable reply). */
export class LlmError extends Error {}

type Block = Record<string, unknown> & { type: string };
type Msg = { role: "system" | "user" | "assistant" | "tool"; content?: unknown; tool_calls?: unknown[]; tool_call_id?: string };

/**
 * Lets the advisor, assistant and document reader talk to any server that speaks the OpenAI chat-completions
 * protocol (llama.cpp, vLLM, LocalAI, LM Studio, or a hosted open-model service) while the rest of the code keeps one
 * message format. The server must support tool calling. PDFs are converted to text here, since this protocol has no
 * PDF input; images are sent as image_url and need a vision model.
 */
export class OpenAiCompatClient {
  constructor(private cfg: { baseUrl: string; apiKey?: string; fetch?: typeof fetch; timeoutMs?: number }) {}

  messages = {
    create: async (p: Anthropic.Messages.MessageCreateParamsNonStreaming): Promise<Anthropic.Messages.Message> => {
      const body: Record<string, unknown> = {
        model: p.model,
        max_tokens: p.max_tokens,
        messages: await toOpenAiMessages(p),
        temperature: 0.2,
      };
      const tools = (p.tools ?? []) as { name: string; description?: string; input_schema: unknown }[];
      if (tools.length) {
        body.tools = tools.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.input_schema } }));
        const tc = p.tool_choice as { type: string; name?: string } | undefined;
        body.tool_choice = tc?.type === "tool" && tc.name ? { type: "function", function: { name: tc.name } } : "auto";
      }
      const f = this.cfg.fetch ?? fetch;
      let res: Response;
      try {
        res = await f(`${this.cfg.baseUrl.replace(/\/+$/, "")}/chat/completions`, {
          method: "POST",
          headers: { "content-type": "application/json", ...(this.cfg.apiKey ? { authorization: `Bearer ${this.cfg.apiKey}` } : {}) },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(this.cfg.timeoutMs ?? 120_000),
        });
      } catch (e) {
        const timedOut = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
        throw new LlmError(timedOut ? "The model server took too long to answer" : "Could not reach the model server");
      }
      const text = await res.text();
      if (!res.ok) {
        // Providers say why in { error: { message } }; showing it turns "try again" into something the owner can fix.
        let why = "";
        try { why = String((JSON.parse(text) as { error?: { message?: unknown } }).error?.message ?? "").slice(0, 300); } catch { why = ""; }
        throw new LlmError(`The model server answered ${res.status}${why ? `: ${why}` : ""}`);
      }
      let json: { choices?: { message?: { content?: string | null; tool_calls?: { id?: string; function?: { name?: string; arguments?: string } }[] } }[] };
      try {
        json = JSON.parse(text);
      } catch {
        throw new LlmError("The model server sent a reply that is not JSON");
      }
      const msg = json.choices?.[0]?.message;
      if (!msg) throw new LlmError("The model server sent no answer");
      const content: Anthropic.Messages.ContentBlock[] = [];
      if (msg.content) content.push({ type: "text", text: msg.content, citations: null } as never);
      for (const [i, c] of (msg.tool_calls ?? []).entries()) {
        let input: unknown = {};
        try { input = c.function?.arguments ? JSON.parse(c.function.arguments) : {}; } catch { input = {}; }
        content.push({ type: "tool_use", id: c.id || `call_${i}`, name: c.function?.name ?? "", input } as never);
      }
      return { id: "openai-compat", type: "message", role: "assistant", model: p.model, content, stop_reason: msg.tool_calls?.length ? "tool_use" : "end_turn", stop_sequence: null, usage: { input_tokens: 0, output_tokens: 0 } } as never;
    },
  };
}

export async function toOpenAiMessages(p: Anthropic.Messages.MessageCreateParamsNonStreaming): Promise<Msg[]> {
  const out: Msg[] = [];
  const system = typeof p.system === "string" ? p.system : (p.system ?? []).map((b) => b.text).join("\n");
  if (system) out.push({ role: "system", content: system });
  for (const m of p.messages) {
    if (typeof m.content === "string") { out.push({ role: m.role, content: m.content }); continue; }
    const blocks = m.content as unknown as Block[];
    if (m.role === "assistant") {
      const text = blocks.filter((b) => b.type === "text").map((b) => String(b.text)).join("\n");
      const calls = blocks.filter((b) => b.type === "tool_use").map((b) => ({ id: String(b.id), type: "function", function: { name: String(b.name), arguments: JSON.stringify(b.input ?? {}) } }));
      out.push({ role: "assistant", content: text || null, ...(calls.length ? { tool_calls: calls } : {}) });
      continue;
    }
    // User turn: tool results become tool messages (they must follow the assistant's calls directly), the rest one user message.
    const parts: unknown[] = [];
    for (const b of blocks) {
      if (b.type === "tool_result") {
        const c = b.content;
        out.push({ role: "tool", tool_call_id: String(b.tool_use_id), content: typeof c === "string" ? c : JSON.stringify(c ?? "") });
      } else if (b.type === "text") {
        parts.push({ type: "text", text: String(b.text) });
      } else if (b.type === "image") {
        const src = b.source as { type: string; media_type: string; data: string };
        parts.push({ type: "image_url", image_url: { url: `data:${src.media_type};base64,${src.data}` } });
      } else if (b.type === "document") {
        const src = b.source as { media_type: string; data: string };
        let text = "";
        try { text = await extractDocumentText(src.media_type, Buffer.from(src.data, "base64")); } catch { text = ""; }
        parts.push({ type: "text", text: text ? `Text of the attached document:\n${text.slice(0, 200_000)}` : "The attached document has no readable text." });
      }
    }
    if (parts.length) out.push({ role: "user", content: parts.length === 1 && (parts[0] as { type: string }).type === "text" ? (parts[0] as { text: string }).text : parts });
  }
  return out;
}

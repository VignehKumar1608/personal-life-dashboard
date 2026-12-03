import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import PDFDocument from "pdfkit";
import { afterEach, describe, expect, it } from "vitest";
import { LlmError, OpenAiCompatClient, toOpenAiMessages } from "../src/lib/openai-compat.js";
import { setup } from "./helpers.js";

const pdf = (text: string) => new Promise<Buffer>((resolve) => {
  const doc = new PDFDocument();
  const chunks: Buffer[] = [];
  doc.on("data", (c: Buffer) => chunks.push(c));
  doc.on("end", () => resolve(Buffer.concat(chunks)));
  doc.text(text);
  doc.end();
});

const fakeFetch = (reply: unknown, status = 200) => {
  const calls: { url: string; init: RequestInit }[] = [];
  const f = (async (url: string, init: RequestInit) => { calls.push({ url, init }); return new Response(JSON.stringify(reply), { status }); }) as unknown as typeof fetch;
  return { f, calls };
};

describe("message translation", () => {
  it("maps the system prompt, tool calls and tool results", async () => {
    const out = await toOpenAiMessages({
      model: "m", max_tokens: 10, system: "Be brief",
      messages: [
        { role: "user", content: "How much do I owe?" },
        { role: "assistant", content: [{ type: "text", text: "Checking" }, { type: "tool_use", id: "c1", name: "get_overview", input: {} }] },
        { role: "user", content: [{ type: "tool_result", tool_use_id: "c1", content: "{\"debt\":1}" }] },
      ],
    } as never);
    expect(out).toEqual([
      { role: "system", content: "Be brief" },
      { role: "user", content: "How much do I owe?" },
      { role: "assistant", content: "Checking", tool_calls: [{ id: "c1", type: "function", function: { name: "get_overview", arguments: "{}" } }] },
      { role: "tool", tool_call_id: "c1", content: "{\"debt\":1}" },
    ]);
  });

  it("turns a PDF into its text and an image into an image_url", async () => {
    const data = (await pdf("Foreclosure after twelve instalments")).toString("base64");
    const out = await toOpenAiMessages({
      model: "m", max_tokens: 10,
      messages: [{ role: "user", content: [{ type: "text", text: "Title: Loan" }, { type: "document", source: { type: "base64", media_type: "application/pdf", data } }, { type: "image", source: { type: "base64", media_type: "image/png", data: "AAAA" } }] }],
    } as never);
    const parts = out[0]!.content as { type: string; text?: string; image_url?: { url: string } }[];
    expect(parts[1]!.text).toContain("Foreclosure after twelve instalments");
    expect(parts[2]!.image_url!.url).toBe("data:image/png;base64,AAAA");
  });
});

describe("OpenAiCompatClient", () => {
  const params = { model: "qwen", max_tokens: 100, system: "s", messages: [{ role: "user", content: "hi" }], tools: [{ name: "submit", description: "d", input_schema: { type: "object", properties: {} } }], tool_choice: { type: "tool", name: "submit" } } as never;

  it("sends function tools with a forced choice and the key, and reads tool calls back", async () => {
    const { f, calls } = fakeFetch({ choices: [{ message: { content: null, tool_calls: [{ id: "x1", function: { name: "submit", arguments: "{\"a\":1}" } }] } }] });
    const c = new OpenAiCompatClient({ baseUrl: "http://llm.local/v1/", apiKey: "k", fetch: f });
    const res = await c.messages.create(params);
    expect(calls[0]!.url).toBe("http://llm.local/v1/chat/completions");
    expect((calls[0]!.init.headers as Record<string, string>).authorization).toBe("Bearer k");
    const sent = JSON.parse(String(calls[0]!.init.body));
    expect(sent).toMatchObject({ model: "qwen", tool_choice: { type: "function", function: { name: "submit" } }, tools: [{ type: "function", function: { name: "submit", parameters: { type: "object", properties: {} } } }] });
    expect(res.content).toEqual([{ type: "tool_use", id: "x1", name: "submit", input: { a: 1 } }]);
    expect(res.stop_reason).toBe("tool_use");
  });

  it("sends no key header when none is set, treats broken tool arguments as empty, and returns plain text", async () => {
    const { f, calls } = fakeFetch({ choices: [{ message: { content: "hello", tool_calls: [{ function: { name: "t", arguments: "{oops" } }] } }] });
    const res = await new OpenAiCompatClient({ baseUrl: "http://x/v1", fetch: f }).messages.create({ ...(params as object), tool_choice: undefined } as never);
    expect((calls[0]!.init.headers as Record<string, string>).authorization).toBeUndefined();
    expect(JSON.parse(String(calls[0]!.init.body)).tool_choice).toBe("auto");
    expect(res.content).toEqual([{ type: "text", text: "hello", citations: null }, { type: "tool_use", id: "call_0", name: "t", input: {} }]);
  });

  it("raises LlmError for a bad status, a bad body and an unreachable server", async () => {
    await expect(new OpenAiCompatClient({ baseUrl: "http://x/v1", fetch: fakeFetch({}, 500).f }).messages.create(params)).rejects.toBeInstanceOf(LlmError);
    await expect(new OpenAiCompatClient({ baseUrl: "http://x/v1", fetch: fakeFetch({ choices: [] }).f }).messages.create(params)).rejects.toBeInstanceOf(LlmError);
    const down = (async () => { throw new Error("ECONNREFUSED"); }) as unknown as typeof fetch;
    await expect(new OpenAiCompatClient({ baseUrl: "http://x/v1", fetch: down }).messages.create(params)).rejects.toBeInstanceOf(LlmError);
  });
});

describe("running the app on an open model server", () => {
  let server: Server | undefined;
  afterEach(() => new Promise<void>((r) => (server ? server.close(() => r()) : r())));

  const start = async (replies: (req: { body: Record<string, unknown>; auth: string | undefined }) => { status: number; json: unknown }) => {
    const seen: { body: Record<string, unknown>; auth: string | undefined }[] = [];
    server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
      let b = "";
      for await (const chunk of req) b += chunk;
      const entry = { body: JSON.parse(b || "{}"), auth: req.headers.authorization };
      seen.push(entry);
      const r = replies(entry);
      res.writeHead(r.status, { "content-type": "application/json" });
      res.end(JSON.stringify(r.json));
    });
    await new Promise<void>((r) => server!.listen(0, "127.0.0.1", () => r()));
    return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`, seen };
  };
  const tc = (name: string, args: unknown) => ({ choices: [{ message: { content: null, tool_calls: [{ id: `id_${name}`, type: "function", function: { name, arguments: JSON.stringify(args) } }] } }] });

  it("answers through the assistant with the configured model name and key", async () => {
    const { url, seen } = await start(({ body }) => {
      const turns = (body.messages as { role: string }[]).filter((m) => m.role === "assistant").length;
      return { status: 200, json: turns === 0 ? tc("get_overview", {}) : tc("submit_answer", { answer: "You have no debts recorded.", caveats: [] }) };
    });
    const t = await setup({ env: { LLM_BASE_URL: url, LLM_MODEL: "qwen2.5-test", LLM_API_KEY: "local-key" } });
    await t.login();
    expect((await t.call("GET", "/assistant/status")).body).toEqual({ aiEnabled: true, model: "qwen2.5-test" });
    const res = await t.call("POST", "/assistant/ask", { question: "How much do I owe?" });
    expect(res.status).toBe(201);
    expect(res.body.answer).toBe("You have no debts recorded.");
    expect(res.body.toolTrace.map((x: { tool: string }) => x.tool)).toEqual(["get_overview"]);
    expect(seen).toHaveLength(2);
    expect(seen.every((s) => s.body.model === "qwen2.5-test" && s.auth === "Bearer local-key")).toBe(true);
    // The tool result went back as a tool message.
    expect((seen[1]!.body.messages as { role: string }[]).map((m) => m.role)).toEqual(["system", "user", "assistant", "tool"]);
  });

  it("shows a friendly error when the model server fails", async () => {
    const { url } = await start(() => ({ status: 500, json: { error: "boom" } }));
    const t = await setup({ env: { LLM_BASE_URL: url, LLM_MODEL: "m" } });
    await t.login();
    const res = await t.call("POST", "/assistant/ask", { question: "What is due?" });
    expect(res.status).toBe(502);
    expect(res.body.error).toContain("did not give an answer");
    expect(res.body.error).toContain("500");
  });

  it("passes on the provider's reason so a wrong key or model can be fixed", async () => {
    const { url } = await start(() => ({ status: 401, json: { error: { message: "Invalid API Key" } } }));
    const t = await setup({ env: { LLM_BASE_URL: url, LLM_MODEL: "m" } });
    await t.login();
    const res = await t.call("POST", "/assistant/ask", { question: "What is due?" });
    expect(res.status).toBe(502);
    expect(res.body.error).toContain("401: Invalid API Key");
  });

  it("is off, and says how to turn it on, when nothing is configured", async () => {
    const t = await setup();
    await t.login();
    const res = await t.call("POST", "/assistant/ask", { question: "What is due?" });
    expect(res.status).toBe(503);
    expect(res.body.error).toContain("LLM_BASE_URL");
  });
});

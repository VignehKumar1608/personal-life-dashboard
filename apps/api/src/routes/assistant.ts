import Anthropic from "@anthropic-ai/sdk";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { audit, HttpError, type Ctx } from "../app.js";
import type { LlmClient } from "../advisor/advisor.js";
import { askAssistant, AssistantUnavailable } from "../assistant/assistant.js";
import { toJson } from "../lib/serialize.js";

const Question = z.object({ question: z.string().trim().min(3).max(1000) });

export async function assistantRoutes(app: FastifyInstance, ctx: Ctx, opts: { client?: LlmClient } = {}) {
  const client: LlmClient | null = opts.client ?? (ctx.env.ANTHROPIC_API_KEY ? new Anthropic({ apiKey: ctx.env.ANTHROPIC_API_KEY }) : null);

  app.get("/assistant/status", async () => ({ aiEnabled: client !== null, model: ctx.env.ADVISOR_MODEL }));

  app.post("/assistant/ask", async (req, reply) => {
    if (!client) throw new HttpError(503, "The assistant is not set up. Add ANTHROPIC_API_KEY to the server settings.");
    const { question } = Question.parse(req.body);
    try {
      const { answer, caveats, trace } = await askAssistant({ ctx, client, model: ctx.env.ADVISOR_MODEL, question });
      const row = await ctx.prisma.assistantExchange.create({ data: { question, answer, caveats, toolTrace: JSON.parse(JSON.stringify(trace)) } });
      await audit(ctx, "create", "assistantExchange", row.id);
      return reply.code(201).send(toJson(row));
    } catch (err) {
      if (err instanceof AssistantUnavailable) throw new HttpError(502, err.message);
      if (err instanceof Anthropic.APIError) throw new HttpError(502, "The AI service could not be reached. Try again in a moment.");
      throw err;
    }
  });

  app.get("/assistant/history", async () => toJson(await ctx.prisma.assistantExchange.findMany({ orderBy: { createdAt: "desc" }, take: 50 })));

  app.delete("/assistant/history/:id", async (req, reply) => {
    const id = (req.params as { id: string }).id;
    if (!(await ctx.prisma.assistantExchange.findUnique({ where: { id } }))) throw new HttpError(404, "Not found");
    await ctx.prisma.assistantExchange.delete({ where: { id } });
    return reply.code(204).send();
  });
}

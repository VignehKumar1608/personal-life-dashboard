import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { audit, HttpError, type Ctx } from "../app.js";
import { AI_NOT_SET_UP, isLlmServiceError, llmFailureText, makeLlm, type LlmClient } from "../advisor/advisor.js";
import { modelName } from "../env.js";
import { askAssistant, AssistantUnavailable } from "../assistant/assistant.js";
import { toJson } from "../lib/serialize.js";

const Question = z.object({ question: z.string().trim().min(3).max(1000) });

export async function assistantRoutes(app: FastifyInstance, ctx: Ctx, opts: { client?: LlmClient } = {}) {
  const client: LlmClient | null = opts.client ?? makeLlm(ctx.env);

  app.get("/assistant/status", async () => ({ aiEnabled: client !== null, model: modelName(ctx.env) }));

  app.post("/assistant/ask", async (req, reply) => {
    if (!client) throw new HttpError(503, `The assistant is not set up. ${AI_NOT_SET_UP}`);
    const { question } = Question.parse(req.body);
    try {
      const { answer, caveats, trace } = await askAssistant({ ctx, client, model: modelName(ctx.env), question });
      const row = await ctx.prisma.assistantExchange.create({ data: { question, answer, caveats, toolTrace: JSON.parse(JSON.stringify(trace)) } });
      await audit(ctx, "create", "assistantExchange", row.id);
      return reply.code(201).send(toJson(row));
    } catch (err) {
      if (err instanceof AssistantUnavailable) throw new HttpError(502, err.message);
      if (isLlmServiceError(err)) { req.log.warn({ err: err }, "model call failed"); throw new HttpError(502, llmFailureText(err)); }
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

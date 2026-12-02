import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import type { FastifyInstance } from "fastify";
import { audit, HttpError, type Ctx } from "../app.js";
import { askAdvisor, AdvisorUnavailable, DISCLAIMER, type LlmClient } from "../advisor/advisor.js";
import { loadAdvisorData } from "../advisor/context.js";
import { runTool } from "../advisor/tools.js";
import { toJson } from "../lib/serialize.js";

const Question = z.object({ question: z.string().trim().min(3).max(1000) });
const Compare = z.object({ extraMonthly: z.number().min(0).max(100_000_000).default(0), lumpSums: z.array(z.object({ month: z.string().regex(/^\d{4}-\d{2}$/), amount: z.number().min(0) })).max(24).default([]) });
const Decision = z.object({ note: z.string().max(1000).optional() });

export async function advisorRoutes(app: FastifyInstance, ctx: Ctx, opts: { client?: LlmClient } = {}) {
  const client: LlmClient | null = opts.client ?? (ctx.env.ANTHROPIC_API_KEY ? new Anthropic({ apiKey: ctx.env.ANTHROPIC_API_KEY }) : null);

  app.get("/advisor/status", async () => ({ aiEnabled: client !== null, model: ctx.env.ADVISOR_MODEL, disclaimer: DISCLAIMER }));

  /** Deterministic strategy comparison. Works without an API key and never calls AI. */
  app.post("/advisor/compare", async (req) => {
    const i = Compare.parse(req.body ?? {});
    const data = await loadAdvisorData(ctx);
    if (!data.debts.length) throw new HttpError(409, "Add a rate and monthly payment to at least one debt first.");
    return { data: { surplus: data.monthly.surplus / 100, leftOut: data.excluded }, result: runTool("compare_strategies", i, data), disclaimer: DISCLAIMER };
  });

  app.post("/advisor/ask", async (req, reply) => {
    if (!client) throw new HttpError(503, "The AI advisor is not set up. Add ANTHROPIC_API_KEY to the server settings.");
    const { question } = Question.parse(req.body);
    const data = await loadAdvisorData(ctx);
    try {
      const { recommendation, trace } = await askAdvisor({ client, model: ctx.env.ADVISOR_MODEL, question, data });
      const { title, summary, ...body } = recommendation;
      const row = await ctx.prisma.advisorRecommendation.create({ data: { question, title, summary, body, toolTrace: JSON.parse(JSON.stringify(trace)), source: "ai" } });
      await audit(ctx, "create", "advisorRecommendation", row.id);
      return reply.code(201).send({ ...(toJson(row) as object), disclaimer: DISCLAIMER });
    } catch (err) {
      if (err instanceof AdvisorUnavailable) throw new HttpError(502, err.message);
      if (err instanceof Anthropic.APIError) throw new HttpError(502, "The AI service could not be reached. Try again in a moment.");
      throw err;
    }
  });

  app.get("/advisor/recommendations", async () => toJson(await ctx.prisma.advisorRecommendation.findMany({ orderBy: { createdAt: "desc" }, take: 50 })));

  for (const [action, status] of [["confirm", "CONFIRMED"], ["dismiss", "DISMISSED"]] as const) {
    app.post(`/advisor/recommendations/:id/${action}`, async (req) => {
      const id = (req.params as { id: string }).id;
      const b = Decision.parse(req.body ?? {});
      const row = await ctx.prisma.advisorRecommendation.findUnique({ where: { id } });
      if (!row) throw new HttpError(404, "Recommendation not found");
      if (row.status !== "DRAFT") throw new HttpError(409, `Already ${row.status.toLowerCase()}`);
      const updated = await ctx.prisma.advisorRecommendation.update({ where: { id }, data: { status, decidedAt: ctx.now(), decisionNote: b.note } });
      await audit(ctx, action, "advisorRecommendation", id);
      return toJson(updated);
    });
  }
}

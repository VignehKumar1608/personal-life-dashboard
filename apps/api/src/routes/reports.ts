import type { FastifyInstance } from "fastify";
import { audit, type Ctx } from "../app.js";
import { todayIn } from "../lib/dates.js";
import { buildFinanceWorkbook } from "../reports.js";

export async function reportRoutes(app: FastifyInstance, ctx: Ctx) {
  /** Household money report as Excel. Contains no account numbers, policy numbers or notes. */
  app.get("/reports/finance.xlsx", async (req, reply) => {
    const buf = await buildFinanceWorkbook(ctx, req.ownerId!);
    await audit(ctx, "export", "financeReport", "finance");
    reply.header("content-type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    reply.header("content-disposition", `attachment; filename="finance-report-${todayIn(ctx.env.TIMEZONE, ctx.now())}.xlsx"`);
    return reply.send(buf);
  });
}

import type { FastifyInstance } from "fastify";
import type { ConstructionExpense, ConstructionProject, ConstructionStage, Prisma } from "@prisma/client";
import { z } from "zod";
import {
  budgetRollup, buildAlerts, contractorSummaries, currentStage, estimateFinalCost, findDependencyCycle, monthlyExpenses, projectSchedule,
  type ExpenseInput, type StageInput,
} from "@pld/finance-engine";
import { audit, HttpError, type Ctx } from "../app.js";
import { big, toJson } from "../lib/serialize.js";
import { fromDate, toDate, todayIn } from "../lib/dates.js";
import { syncMilestoneReminder, syncWarrantyReminder } from "../reminders.js";
import { buildWorkbook } from "../construction-report.js";
import { buildConstructionPdf } from "../reports.js";

/** Standard budget lines from the project brief; created with 0 budget so the owner only fills in amounts. */
export const DEFAULT_CATEGORIES = [
  "Land and property costs", "Architect and design fees", "Structural engineering", "Approvals and permits", "Foundation and basement",
  "Columns and structural work", "Brickwork and walls", "Roofing and slab work", "Plumbing", "Electrical work", "Flooring",
  "Doors and windows", "Painting", "Interior work", "Kitchen", "Bathrooms", "Staircase and railing", "Landscaping",
  "Water and drainage", "Labour", "Materials", "Contingency", "Other expenses",
];

const paise = z.number().int().nonnegative();
const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const id = z.string().uuid();
const opt = <T extends z.ZodTypeAny>(t: T) => t.nullish();

const ProjectInput = z.object({
  name: z.string().min(1), location: opt(z.string()), plotDimensions: opt(z.string()), builtUpAreaSqft: opt(z.number().positive()),
  floors: opt(z.number().int().positive()), constructionType: opt(z.string()), startDate: opt(ymd), targetCompletion: opt(ymd),
  fundsAvailable: opt(paise), architect: opt(z.string()), engineer: opt(z.string()), permissions: opt(z.string()), notes: opt(z.string()),
});
const date = (v: string | null | undefined) => (v === undefined ? undefined : v === null ? null : toDate(v));

const CategoryInput = z.object({ name: z.string().min(1), approved: paise.default(0), revised: opt(paise), sortOrder: z.number().int().optional() });
const ContractorInput = z.object({
  name: z.string().min(1), trade: opt(z.string()), phone: opt(z.string()), email: opt(z.string()), contractAmount: opt(paise),
  warrantyUntil: opt(ymd), warrantyNotes: opt(z.string()), workDone: opt(z.string()), workPending: opt(z.string()), notes: opt(z.string()),
});
const StageInputSchema = z.object({
  name: z.string().min(1), plannedStart: opt(ymd), plannedEnd: opt(ymd), actualStart: opt(ymd), actualEnd: opt(ymd), budget: opt(paise),
  status: z.enum(["NOT_STARTED", "IN_PROGRESS", "DONE", "BLOCKED"]).default("NOT_STARTED"),
  completionPct: z.number().int().min(0).max(100).default(0), contractorId: opt(id), dependsOn: z.array(id).default([]),
  sortOrder: z.number().int().optional(), notes: opt(z.string()),
});
const ExpenseSchema = z.object({
  date: ymd, amount: paise.refine((v) => v > 0, "must be more than 0"), categoryId: id, status: z.enum(["COMMITTED", "PAID"]).default("PAID"),
  contractorId: opt(id), stageId: opt(id), paymentMethod: opt(z.string()), invoiceNumber: opt(z.string()), notes: opt(z.string()),
});
const MilestoneSchema = z.object({
  name: z.string().min(1), amount: paise.refine((v) => v > 0, "must be more than 0"), dueDate: ymd, categoryId: id, contractorId: opt(id), stageId: opt(id),
});

async function project(ctx: Ctx, pid: string): Promise<ConstructionProject> {
  const p = await ctx.prisma.constructionProject.findFirst({ where: { id: pid, deletedAt: null } });
  if (!p) throw new HttpError(404, "Project not found");
  return p;
}

const expenseInput = (e: ConstructionExpense): ExpenseInput => ({
  id: e.id, categoryId: e.categoryId, amount: Number(e.amount), status: e.status, date: fromDate(e.date)!,
  contractorId: e.contractorId, stageId: e.stageId, invoiceNumber: e.invoiceNumber,
});
const stageInput = (s: ConstructionStage): StageInput => ({
  id: s.id, name: s.name, status: s.status, completionPct: s.completionPct, plannedStart: fromDate(s.plannedStart), plannedEnd: fromDate(s.plannedEnd),
  actualStart: fromDate(s.actualStart), actualEnd: fromDate(s.actualEnd), dependsOn: s.dependsOn,
});

/** Loads everything a report or overview needs and runs the calculations. */
export async function computeOverview(ctx: Ctx, p: ConstructionProject) {
  const today = todayIn(ctx.env.TIMEZONE, ctx.now());
  const live = { projectId: p.id, deletedAt: null };
  const [categories, stages, contractors, expenses, milestones] = await Promise.all([
    ctx.prisma.budgetCategory.findMany({ where: { projectId: p.id }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
    ctx.prisma.constructionStage.findMany({ where: { projectId: p.id }, orderBy: { sortOrder: "asc" } }),
    ctx.prisma.contractor.findMany({ where: live, orderBy: { name: "asc" } }),
    ctx.prisma.constructionExpense.findMany({ where: live, orderBy: { date: "desc" } }),
    ctx.prisma.paymentMilestone.findMany({ where: live, orderBy: { dueDate: "asc" } }),
  ]);
  const exps = expenses.map(expenseInput);
  const rollup = budgetRollup(categories.map((c) => ({ id: c.id, name: c.name, approved: Number(c.approved), revised: c.revised === null ? null : Number(c.revised) })), exps);
  const estimate = estimateFinalCost(rollup, p.fundsAvailable === null ? null : Number(p.fundsAvailable));
  const schedule = projectSchedule(stages.map(stageInput), today);
  const contractorIn = contractors.map((c) => ({ id: c.id, name: c.name, contractAmount: c.contractAmount === null ? null : Number(c.contractAmount), warrantyUntil: fromDate(c.warrantyUntil) }));
  const msIn = milestones.map((m) => ({ id: m.id, name: m.name, amount: Number(m.amount), dueDate: fromDate(m.dueDate)!, status: m.status, contractorId: m.contractorId }));
  const alerts = buildAlerts({ today, rollup, estimate, schedule, milestones: msIn, contractors: contractorIn, expenses: exps });
  return {
    today, categories, stages, contractors, expenses, milestones, rollup, estimate, schedule, alerts,
    contractorSummaries: contractorSummaries(contractorIn, exps), monthly: monthlyExpenses(exps), current: currentStage(schedule),
  };
}

async function checkStageLinks(ctx: Ctx, pid: string, data: { contractorId?: string | null; dependsOn?: string[] }, selfId?: string) {
  if (data.contractorId && !(await ctx.prisma.contractor.findFirst({ where: { id: data.contractorId, projectId: pid, deletedAt: null } }))) throw new HttpError(400, "Unknown contractor");
  if (data.dependsOn?.length) {
    const found = await ctx.prisma.constructionStage.count({ where: { id: { in: data.dependsOn }, projectId: pid } });
    if (found !== new Set(data.dependsOn).size) throw new HttpError(400, "A stage depends on one that is not in this project");
    if (selfId && data.dependsOn.includes(selfId)) throw new HttpError(400, "A stage cannot depend on itself");
  }
}

async function checkRefs(ctx: Ctx, pid: string, d: { categoryId?: string; contractorId?: string | null; stageId?: string | null }) {
  const bad = async (what: string, ok: Promise<unknown>) => { if (!(await ok)) throw new HttpError(400, `Unknown ${what}`); };
  if (d.categoryId) await bad("budget category", ctx.prisma.budgetCategory.findFirst({ where: { id: d.categoryId, projectId: pid } }));
  if (d.contractorId) await bad("contractor", ctx.prisma.contractor.findFirst({ where: { id: d.contractorId, projectId: pid, deletedAt: null } }));
  if (d.stageId) await bad("stage", ctx.prisma.constructionStage.findFirst({ where: { id: d.stageId, projectId: pid } }));
}

/** Two bills with the same invoice number from the same contractor are the same bill. */
async function checkDuplicateInvoice(ctx: Ctx, pid: string, contractorId: string | null | undefined, invoice: string | null | undefined, exceptId?: string) {
  const inv = invoice?.trim();
  if (!inv || !contractorId) return;
  const dup = await ctx.prisma.constructionExpense.findFirst({
    where: { projectId: pid, contractorId, deletedAt: null, invoiceNumber: { equals: inv, mode: "insensitive" }, ...(exceptId ? { id: { not: exceptId } } : {}) },
  });
  if (dup) throw new HttpError(409, "An expense with this invoice number already exists for this contractor", { existing: toJson(dup) });
}

export async function constructionRoutes(app: FastifyInstance, ctx: Ctx) {
  // ---------- Projects ----------
  app.get("/construction/projects", async () => toJson(await ctx.prisma.constructionProject.findMany({ where: { deletedAt: null }, orderBy: { createdAt: "asc" } })));

  app.post("/construction/projects", async (req, reply) => {
    const b = ProjectInput.extend({ seedCategories: z.boolean().default(true) }).parse(req.body);
    const { seedCategories, ...rest } = b;
    const p = await ctx.prisma.constructionProject.create({
      data: {
        ...rest, builtUpAreaSqft: rest.builtUpAreaSqft ?? null, startDate: date(rest.startDate), targetCompletion: date(rest.targetCompletion), fundsAvailable: big(rest.fundsAvailable),
        ...(seedCategories ? { categories: { create: DEFAULT_CATEGORIES.map((name, i) => ({ name, sortOrder: i })) } } : {}),
      },
    });
    await audit(ctx, "create", "constructionProject", p.id);
    return reply.code(201).send(toJson(p));
  });

  app.get("/construction/projects/:id", async (req) => toJson(await project(ctx, (req.params as { id: string }).id)));

  app.patch("/construction/projects/:id", async (req) => {
    const p = await project(ctx, (req.params as { id: string }).id);
    const b = ProjectInput.partial().parse(req.body);
    const u = await ctx.prisma.constructionProject.update({
      where: { id: p.id },
      data: { ...b, builtUpAreaSqft: b.builtUpAreaSqft, startDate: date(b.startDate), targetCompletion: date(b.targetCompletion), fundsAvailable: big(b.fundsAvailable) },
    });
    await audit(ctx, "update", "constructionProject", p.id, { fields: Object.keys(b) });
    return toJson(u);
  });

  // ---------- Overview and report ----------
  app.get("/construction/projects/:id/overview", async (req) => {
    const p = await project(ctx, (req.params as { id: string }).id);
    const o = await computeOverview(ctx, p);
    return {
      project: toJson(p),
      today: o.today,
      totals: o.rollup.totals,
      uncategorised: o.rollup.uncategorised,
      categories: o.rollup.categories.map((c) => ({ ...c, revised: (() => { const r = o.categories.find((x) => x.id === c.id)!.revised; return r === null ? null : Number(r); })() })),
      estimate: o.estimate,
      schedule: { plannedCompletion: o.schedule.plannedCompletion, projectedCompletion: o.schedule.projectedCompletion, delayDays: o.schedule.delayDays, targetCompletion: fromDate(p.targetCompletion) },
      currentStage: o.current,
      stages: o.schedule.stages.map((s) => ({ ...s, ...(() => { const r = o.stages.find((x) => x.id === s.id)!; return { contractorId: r.contractorId, dependsOn: r.dependsOn, budget: r.budget === null ? null : Number(r.budget) }; })() })),
      contractors: o.contractorSummaries.map((s) => ({ ...s, ...(() => { const c = o.contractors.find((x) => x.id === s.id)!; return { trade: c.trade, phone: c.phone, email: c.email, warrantyUntil: fromDate(c.warrantyUntil), workDone: c.workDone, workPending: c.workPending }; })() })),
      milestones: toJson(o.milestones.filter((m) => m.status !== "PAID")),
      monthly: o.monthly,
      alerts: o.alerts,
    };
  });

  app.get("/construction/projects/:id/report.xlsx", async (req, reply) => {
    const p = await project(ctx, (req.params as { id: string }).id);
    const o = await computeOverview(ctx, p);
    const buf = await buildWorkbook(p, o);
    await audit(ctx, "export", "constructionReport", p.id);
    reply.header("content-type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    reply.header("content-disposition", `attachment; filename="construction-report-${o.today}.xlsx"`);
    return reply.send(buf);
  });

  app.get("/construction/projects/:id/report.pdf", async (req, reply) => {
    const p = await project(ctx, (req.params as { id: string }).id);
    const o = await computeOverview(ctx, p);
    const buf = await buildConstructionPdf(p, o);
    await audit(ctx, "export", "constructionReport", p.id);
    reply.header("content-type", "application/pdf");
    reply.header("content-disposition", `attachment; filename="construction-report-${o.today}.pdf"`);
    return reply.send(buf);
  });

  // ---------- Budget categories ----------
  app.get("/construction/projects/:id/categories", async (req) => toJson(await ctx.prisma.budgetCategory.findMany({ where: { projectId: (req.params as { id: string }).id }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] })));

  app.post("/construction/projects/:id/categories", async (req, reply) => {
    const p = await project(ctx, (req.params as { id: string }).id);
    const b = CategoryInput.parse(req.body);
    if (await ctx.prisma.budgetCategory.findUnique({ where: { projectId_name: { projectId: p.id, name: b.name } } })) throw new HttpError(409, "A category with this name already exists");
    const c = await ctx.prisma.budgetCategory.create({ data: { projectId: p.id, name: b.name, approved: BigInt(b.approved), revised: big(b.revised), sortOrder: b.sortOrder ?? 100 } });
    return reply.code(201).send(toJson(c));
  });

  app.patch("/construction/categories/:id", async (req) => {
    const b = CategoryInput.partial().parse(req.body);
    const c = await ctx.prisma.budgetCategory.update({ where: { id: (req.params as { id: string }).id }, data: { ...b, approved: big(b.approved) ?? undefined, revised: big(b.revised) } });
    await audit(ctx, "update", "budgetCategory", c.id, { fields: Object.keys(b) });
    return toJson(c);
  });

  app.delete("/construction/categories/:id", async (req, reply) => {
    const cid = (req.params as { id: string }).id;
    const used = await ctx.prisma.constructionExpense.count({ where: { categoryId: cid, deletedAt: null } }) + await ctx.prisma.paymentMilestone.count({ where: { categoryId: cid, deletedAt: null } });
    if (used > 0) throw new HttpError(409, "This category has expenses. Move or delete them first.");
    await ctx.prisma.budgetCategory.delete({ where: { id: cid } });
    return reply.code(204).send();
  });

  // ---------- Contractors ----------
  app.post("/construction/projects/:id/contractors", async (req, reply) => {
    const p = await project(ctx, (req.params as { id: string }).id);
    const b = ContractorInput.parse(req.body);
    const c = await ctx.prisma.contractor.create({ data: { ...b, projectId: p.id, contractAmount: big(b.contractAmount), warrantyUntil: date(b.warrantyUntil) } });
    await syncWarrantyReminder(ctx, c);
    return reply.code(201).send(toJson(c));
  });

  app.patch("/construction/contractors/:id", async (req) => {
    const b = ContractorInput.partial().parse(req.body);
    const c = await ctx.prisma.contractor.update({ where: { id: (req.params as { id: string }).id }, data: { ...b, contractAmount: big(b.contractAmount), warrantyUntil: date(b.warrantyUntil) } });
    await syncWarrantyReminder(ctx, c);
    await audit(ctx, "update", "contractor", c.id, { fields: Object.keys(b) });
    return toJson(c);
  });

  app.delete("/construction/contractors/:id", async (req, reply) => {
    const c = await ctx.prisma.contractor.update({ where: { id: (req.params as { id: string }).id }, data: { deletedAt: ctx.now() } });
    await syncWarrantyReminder(ctx, c);
    return reply.code(204).send();
  });

  // ---------- Stages ----------
  app.post("/construction/projects/:id/stages", async (req, reply) => {
    const p = await project(ctx, (req.params as { id: string }).id);
    const b = StageInputSchema.parse(req.body);
    await checkStageLinks(ctx, p.id, b);
    const count = await ctx.prisma.constructionStage.count({ where: { projectId: p.id } });
    const s = await ctx.prisma.constructionStage.create({
      data: { ...b, projectId: p.id, plannedStart: date(b.plannedStart), plannedEnd: date(b.plannedEnd), actualStart: date(b.actualStart), actualEnd: date(b.actualEnd), budget: big(b.budget), sortOrder: b.sortOrder ?? count },
    });
    return reply.code(201).send(toJson(s));
  });

  app.patch("/construction/stages/:id", async (req) => {
    const sid = (req.params as { id: string }).id;
    const existing = await ctx.prisma.constructionStage.findUnique({ where: { id: sid } });
    if (!existing) throw new HttpError(404, "Stage not found");
    const b = StageInputSchema.partial().parse(req.body);
    await checkStageLinks(ctx, existing.projectId, b, sid);
    if (b.dependsOn) {
      const all = await ctx.prisma.constructionStage.findMany({ where: { projectId: existing.projectId } });
      const cycle = findDependencyCycle(all.map((s) => ({ id: s.id, dependsOn: s.id === sid ? b.dependsOn! : s.dependsOn })));
      if (cycle) throw new HttpError(400, "These dependencies form a loop", { cycle });
    }
    const today = todayIn(ctx.env.TIMEZONE, ctx.now());
    // Finishing a stage fills in what is obvious, so the schedule projection uses real dates.
    const finishing = b.status === "DONE" && existing.status !== "DONE";
    const starting = b.status === "IN_PROGRESS" && !existing.actualStart && b.actualStart === undefined;
    const s = await ctx.prisma.constructionStage.update({
      where: { id: sid },
      data: {
        ...b, plannedStart: date(b.plannedStart), plannedEnd: date(b.plannedEnd), actualStart: starting ? toDate(today) : date(b.actualStart),
        actualEnd: finishing && b.actualEnd === undefined ? toDate(today) : date(b.actualEnd), budget: big(b.budget),
        ...(finishing ? { completionPct: 100 } : {}),
      },
    });
    await audit(ctx, "update", "constructionStage", sid, { fields: Object.keys(b) });
    return toJson(s);
  });

  app.delete("/construction/stages/:id", async (req, reply) => {
    const sid = (req.params as { id: string }).id;
    const s = await ctx.prisma.constructionStage.findUnique({ where: { id: sid } });
    if (!s) throw new HttpError(404, "Stage not found");
    await ctx.prisma.$transaction([
      ctx.prisma.constructionExpense.updateMany({ where: { stageId: sid }, data: { stageId: null } }),
      ctx.prisma.paymentMilestone.updateMany({ where: { stageId: sid }, data: { stageId: null } }),
      ...(await ctx.prisma.constructionStage.findMany({ where: { projectId: s.projectId, dependsOn: { has: sid } } })).map((o) =>
        ctx.prisma.constructionStage.update({ where: { id: o.id }, data: { dependsOn: o.dependsOn.filter((d) => d !== sid) } })),
      ctx.prisma.constructionStage.delete({ where: { id: sid } }),
    ]);
    return reply.code(204).send();
  });

  // ---------- Expenses ----------
  app.get("/construction/projects/:id/expenses", async (req) => {
    const p = await project(ctx, (req.params as { id: string }).id);
    const q = z.object({ month: z.string().regex(/^\d{4}-\d{2}$/).optional(), categoryId: id.optional(), contractorId: id.optional() }).parse(req.query);
    const where: Prisma.ConstructionExpenseWhereInput = { projectId: p.id, deletedAt: null, categoryId: q.categoryId, contractorId: q.contractorId };
    if (q.month) {
      const [y, m] = q.month.split("-").map(Number) as [number, number];
      where.date = { gte: new Date(Date.UTC(y, m - 1, 1)), lt: new Date(Date.UTC(y, m, 1)) };
    }
    return toJson(await ctx.prisma.constructionExpense.findMany({ where, orderBy: { date: "desc" } }));
  });

  app.post("/construction/projects/:id/expenses", async (req, reply) => {
    const p = await project(ctx, (req.params as { id: string }).id);
    const b = ExpenseSchema.parse(req.body);
    await checkRefs(ctx, p.id, b);
    await checkDuplicateInvoice(ctx, p.id, b.contractorId, b.invoiceNumber);
    const e = await ctx.prisma.constructionExpense.create({ data: { ...b, projectId: p.id, date: toDate(b.date), amount: BigInt(b.amount), invoiceNumber: b.invoiceNumber?.trim() || null } });
    await audit(ctx, "create", "constructionExpense", e.id);
    return reply.code(201).send(toJson(e));
  });

  app.patch("/construction/expenses/:id", async (req) => {
    const eid = (req.params as { id: string }).id;
    const existing = await ctx.prisma.constructionExpense.findFirst({ where: { id: eid, deletedAt: null }, include: { milestone: true } });
    if (!existing) throw new HttpError(404, "Expense not found");
    const b = ExpenseSchema.partial().parse(req.body);
    await checkRefs(ctx, existing.projectId, b);
    await checkDuplicateInvoice(ctx, existing.projectId, b.contractorId ?? existing.contractorId, b.invoiceNumber ?? existing.invoiceNumber, eid);
    const e = await ctx.prisma.$transaction(async (tx) => {
      const u = await tx.constructionExpense.update({
        where: { id: eid },
        data: { ...b, date: b.date ? toDate(b.date) : undefined, amount: b.amount === undefined ? undefined : BigInt(b.amount), invoiceNumber: b.invoiceNumber === undefined ? undefined : b.invoiceNumber?.trim() || null },
      });
      // Keep a linked milestone in step with its expense.
      if (existing.milestone) {
        await tx.paymentMilestone.update({
          where: { id: existing.milestone.id },
          data: { status: u.status === "PAID" ? "PAID" : "PENDING", amount: u.amount, categoryId: u.categoryId, contractorId: u.contractorId, stageId: u.stageId, ...(u.status === "COMMITTED" ? { dueDate: u.date } : {}) },
        });
      }
      return u;
    });
    if (existing.milestone) {
      const m = await ctx.prisma.paymentMilestone.findUniqueOrThrow({ where: { id: existing.milestone.id } });
      await syncMilestoneReminder(ctx, m);
    }
    await audit(ctx, "update", "constructionExpense", eid, { fields: Object.keys(b) });
    return toJson(e);
  });

  app.delete("/construction/expenses/:id", async (req, reply) => {
    const eid = (req.params as { id: string }).id;
    const e = await ctx.prisma.constructionExpense.findFirst({ where: { id: eid, deletedAt: null }, include: { milestone: true } });
    if (!e) throw new HttpError(404, "Expense not found");
    await ctx.prisma.$transaction(async (tx) => {
      await tx.constructionExpense.update({ where: { id: eid }, data: { deletedAt: ctx.now() } });
      if (e.milestone) await tx.paymentMilestone.update({ where: { id: e.milestone.id }, data: { deletedAt: ctx.now() } });
    });
    if (e.milestone) await syncMilestoneReminder(ctx, { ...e.milestone, deletedAt: ctx.now() });
    await audit(ctx, "delete", "constructionExpense", eid);
    return reply.code(204).send();
  });

  // ---------- Payment milestones ----------
  app.get("/construction/projects/:id/milestones", async (req) =>
    toJson(await ctx.prisma.paymentMilestone.findMany({ where: { projectId: (req.params as { id: string }).id, deletedAt: null }, orderBy: { dueDate: "asc" } })));

  app.post("/construction/projects/:id/milestones", async (req, reply) => {
    const p = await project(ctx, (req.params as { id: string }).id);
    const b = MilestoneSchema.parse(req.body);
    await checkRefs(ctx, p.id, b);
    const m = await ctx.prisma.$transaction(async (tx) => {
      const exp = await tx.constructionExpense.create({
        data: { projectId: p.id, categoryId: b.categoryId, contractorId: b.contractorId ?? null, stageId: b.stageId ?? null, date: toDate(b.dueDate), amount: BigInt(b.amount), status: "COMMITTED", notes: `Milestone: ${b.name}` },
      });
      return tx.paymentMilestone.create({
        data: { projectId: p.id, name: b.name, amount: BigInt(b.amount), dueDate: toDate(b.dueDate), categoryId: b.categoryId, contractorId: b.contractorId ?? null, stageId: b.stageId ?? null, expenseId: exp.id },
      });
    });
    await syncMilestoneReminder(ctx, m);
    await audit(ctx, "create", "paymentMilestone", m.id);
    return reply.code(201).send(toJson(m));
  });

  app.patch("/construction/milestones/:id", async (req) => {
    const mid = (req.params as { id: string }).id;
    const existing = await ctx.prisma.paymentMilestone.findFirst({ where: { id: mid, deletedAt: null } });
    if (!existing) throw new HttpError(404, "Milestone not found");
    if (existing.status === "PAID") throw new HttpError(409, "This payment is already made. Edit the expense instead.");
    const b = MilestoneSchema.partial().parse(req.body);
    await checkRefs(ctx, existing.projectId, b);
    const m = await ctx.prisma.$transaction(async (tx) => {
      const u = await tx.paymentMilestone.update({
        where: { id: mid }, data: { ...b, amount: b.amount === undefined ? undefined : BigInt(b.amount), dueDate: b.dueDate ? toDate(b.dueDate) : undefined },
      });
      if (u.expenseId) {
        await tx.constructionExpense.update({
          where: { id: u.expenseId }, data: { amount: u.amount, date: u.dueDate, categoryId: u.categoryId, contractorId: u.contractorId, stageId: u.stageId, notes: `Milestone: ${u.name}` },
        });
      }
      return u;
    });
    await syncMilestoneReminder(ctx, m);
    return toJson(m);
  });

  app.delete("/construction/milestones/:id", async (req, reply) => {
    const mid = (req.params as { id: string }).id;
    const m = await ctx.prisma.paymentMilestone.findFirst({ where: { id: mid, deletedAt: null } });
    if (!m) throw new HttpError(404, "Milestone not found");
    if (m.status === "PAID") throw new HttpError(409, "This payment is already made. Delete the expense instead.");
    await ctx.prisma.$transaction([
      ctx.prisma.paymentMilestone.update({ where: { id: mid }, data: { deletedAt: ctx.now() } }),
      ...(m.expenseId ? [ctx.prisma.constructionExpense.update({ where: { id: m.expenseId }, data: { deletedAt: ctx.now() } })] : []),
    ]);
    await syncMilestoneReminder(ctx, { ...m, deletedAt: ctx.now() });
    return reply.code(204).send();
  });

  /** Pay a milestone: the linked commitment becomes a paid expense dated when it was paid. */
  app.post("/construction/milestones/:id/pay", async (req) => {
    const mid = (req.params as { id: string }).id;
    const m = await ctx.prisma.paymentMilestone.findFirst({ where: { id: mid, deletedAt: null } });
    if (!m) throw new HttpError(404, "Milestone not found");
    if (m.status === "PAID") throw new HttpError(409, "Already paid");
    const b = z.object({ paidDate: ymd, amount: paise.optional(), invoiceNumber: opt(z.string()), paymentMethod: opt(z.string()) }).parse(req.body);
    await checkDuplicateInvoice(ctx, m.projectId, m.contractorId, b.invoiceNumber, m.expenseId ?? undefined);
    const amount = b.amount !== undefined ? BigInt(b.amount) : m.amount;
    const updated = await ctx.prisma.$transaction(async (tx) => {
      if (m.expenseId) {
        await tx.constructionExpense.update({
          where: { id: m.expenseId }, data: { status: "PAID", date: toDate(b.paidDate), amount, invoiceNumber: b.invoiceNumber?.trim() || null, paymentMethod: b.paymentMethod ?? null },
        });
      }
      return tx.paymentMilestone.update({ where: { id: mid }, data: { status: "PAID", amount } });
    });
    await syncMilestoneReminder(ctx, updated);
    await audit(ctx, "pay", "paymentMilestone", mid);
    return toJson(updated);
  });
}

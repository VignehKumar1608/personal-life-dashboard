import {
  fixedDepositMaturity, goalProgressPct, monthsBetween, planVsActual, projectSavings, recurringDepositMaturity, requiredMonthlyContribution, targetAchievementMonth,
} from "@pld/finance-engine";
import type { GoalContribution, Investment, SavingsGoal } from "@prisma/client";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { audit, HttpError, type Ctx } from "../app.js";
import { fromDate, toDate, todayIn } from "../lib/dates.js";
import { big, toJson } from "../lib/serialize.js";
import { upsertSourced } from "../reminders.js";

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD");
const ymo = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "use YYYY-MM");
const paise = z.number().int().nonnegative().max(1e13);
const opt = <T extends z.ZodTypeAny>(t: T) => t.nullish();

export const GOAL_KINDS = ["emergency_fund", "debt_repayment", "home_construction", "insurance", "family", "education", "retirement", "custom"] as const;
export const INVESTMENT_KINDS = ["savings_account", "fd", "rd", "mutual_fund", "stock", "gold", "ppf_epf", "other"] as const;
/** Values that move with markets and so go stale if not refreshed by hand. */
const MARKET_KINDS = new Set(["mutual_fund", "stock", "gold", "other"]);
const STALE_DAYS = 30;

const GoalInput = z.object({
  name: z.string().trim().min(1).max(120),
  kind: z.enum(GOAL_KINDS).default("custom"),
  targetAmount: paise.refine((v) => v > 0, "must be more than 0"),
  targetDate: opt(ymd),
  openingAmount: paise.default(0),
  monthlyContribution: paise.default(0),
  expectedAnnualRatePct: opt(z.number().min(0).max(40)),
  startMonth: opt(ymo),
  notes: opt(z.string().max(2000)),
});
const InvestmentInput = z.object({
  name: z.string().trim().min(1).max(120),
  kind: z.enum(INVESTMENT_KINDS),
  institution: opt(z.string().max(120)),
  investedAmount: paise,
  currentValue: paise,
  valueAsOf: opt(ymd),
  annualRatePct: opt(z.number().min(0).max(100)),
  startDate: opt(ymd),
  maturityDate: opt(ymd),
  maturityAmount: opt(paise),
  monthlyAmount: opt(paise),
  notes: opt(z.string().max(2000)),
});

const ymOf = (d: Date) => fromDate(d)!.slice(0, 7);
const rate = (g: SavingsGoal) => g.expectedAnnualRatePct?.toNumber() ?? 0;

type GoalWith = SavingsGoal & { contributions: GoalContribution[] };

/** Everything the goal page shows. All figures come from the engine; nothing is estimated here. */
export function goalView(g: GoalWith, today: string) {
  const month = today.slice(0, 7);
  const target = Number(g.targetAmount);
  const contributed = g.contributions.reduce((s, c) => s + Number(c.amount), 0);
  const current = Number(g.openingAmount) + contributed;
  const planned = Number(g.monthlyContribution);
  const targetMonth = g.targetDate ? ymOf(g.targetDate) : null;
  const done = current >= target;

  const monthsLeft = targetMonth ? Math.max(1, monthsBetween(month, targetMonth)) : null;
  const requiredMonthly = !done && monthsLeft ? requiredMonthlyContribution({ opening: current, target, months: monthsLeft, annualRatePct: rate(g) }) : 0;
  // Projection starts next month: this month's contribution is already in `current` once recorded.
  const achieves = done ? month : targetAchievementMonth({ opening: current, monthlyContribution: planned, annualRatePct: rate(g), startMonth: month, target });
  const onTrack = done ? true : targetMonth && achieves ? achieves <= targetMonth : null;

  const horizon = Math.min(120, Math.max(24, (monthsLeft ?? 0) + 1));
  const series = projectSavings({ opening: current, monthlyContribution: planned, annualRatePct: rate(g), startMonth: month, months: horizon });
  const byYear: { year: number; balance: number }[] = [];
  for (const m of series) if (m.month.endsWith("-12") || m === series[series.length - 1]) byYear.push({ year: Number(m.month.slice(0, 4)), balance: m.balance });

  const actualByMonth = new Map<string, number>();
  for (const c of g.contributions) actualByMonth.set(ymOf(c.month), (actualByMonth.get(ymOf(c.month)) ?? 0) + Number(c.amount));
  const from = ymOf(g.startMonth);
  const comparison = planned > 0 && from <= month ? planVsActual({ plannedMonthly: planned, fromMonth: from, toMonth: month, actualByMonth }) : [];
  const behindBy = comparison.length ? -Math.min(0, comparison[comparison.length - 1]!.cumulativeDifference) : 0;

  const status = done ? "complete" : g.archivedAt ? "archived" : !targetMonth ? "no_date" : onTrack ? "on_track" : "behind";
  return {
    ...(toJson({ ...g, contributions: undefined }) as object),
    current, progressPct: goalProgressPct(current, target), remaining: Math.max(0, target - current),
    monthsLeft, requiredMonthly, plannedMonthly: planned, expectedAchievementMonth: achieves, onTrack, status,
    shortfallMonthly: Math.max(0, requiredMonthly - planned),
    expected: { byMonth: series.slice(0, 24).map((m) => ({ month: m.month, balance: m.balance })), byYear },
    planVsActual: { rows: comparison.slice(-12), behindBy },
  };
}

function investmentView(i: Investment, today: string) {
  const asOf = fromDate(i.valueAsOf)!;
  const ageDays = Math.round((Date.parse(today) - Date.parse(asOf)) / 86_400_000);
  const invested = Number(i.investedAmount);
  const value = Number(i.currentValue);
  // FD and RD maturity is shown as stated by the bank, otherwise as an estimate that is labelled as one.
  let maturity: { amount: number; estimated: boolean } | null = i.maturityAmount !== null ? { amount: Number(i.maturityAmount), estimated: false } : null;
  if (!maturity && i.maturityDate && i.startDate && i.annualRatePct !== null && (i.kind === "fd" || i.kind === "rd")) {
    const months = Math.max(0, monthsBetween(ymOf(i.startDate), ymOf(i.maturityDate)));
    if (i.kind === "fd") maturity = { amount: fixedDepositMaturity({ principal: invested, annualRatePct: i.annualRatePct.toNumber(), months }), estimated: true };
    else if (i.monthlyAmount) maturity = { amount: recurringDepositMaturity({ monthlyDeposit: Number(i.monthlyAmount), annualRatePct: i.annualRatePct.toNumber(), months }), estimated: true };
  }
  return {
    ...(toJson({ ...i, values: undefined }) as object),
    gain: value - invested, gainPct: invested > 0 ? Math.round(((value - invested) / invested) * 1000) / 10 : null,
    valueAgeDays: ageDays, stale: MARKET_KINDS.has(i.kind) && ageDays > STALE_DAYS, maturity,
  };
}

async function syncInvestmentReminder(ctx: Ctx, i: Investment) {
  return upsertSourced(ctx, "investment", i.id, !i.deletedAt && !i.closedAt && i.maturityDate ? {
    title: `${i.name} matures`, category: "custom", dueAt: fromDate(i.maturityDate)!, rrule: null, offsetsDays: [7, 0], priority: 2,
  } : null);
}

export async function savingsRoutes(app: FastifyInstance, ctx: Ctx) {
  const today = () => todayIn(ctx.env.TIMEZONE, ctx.now());
  const goalData = (b: z.infer<typeof GoalInput>) => ({
    name: b.name, kind: b.kind, targetAmount: BigInt(b.targetAmount), targetDate: b.targetDate ? toDate(b.targetDate) : null,
    openingAmount: BigInt(b.openingAmount), monthlyContribution: BigInt(b.monthlyContribution), expectedAnnualRatePct: b.expectedAnnualRatePct ?? null,
    startMonth: toDate(`${b.startMonth ?? today().slice(0, 7)}-01`), notes: b.notes ?? null,
  });
  const loadGoal = async (id: string) => {
    const g = await ctx.prisma.savingsGoal.findUnique({ where: { id }, include: { contributions: { orderBy: { month: "desc" } } } });
    if (!g) throw new HttpError(404, "Goal not found");
    return g;
  };

  // ---------- Goals ----------
  app.get("/savings/goals", async (req) => {
    const { archived } = z.object({ archived: z.enum(["1"]).optional() }).parse(req.query);
    const rows = await ctx.prisma.savingsGoal.findMany({ where: archived ? {} : { archivedAt: null }, include: { contributions: true }, orderBy: { createdAt: "asc" } });
    return rows.map((g) => goalView(g, today()));
  });

  app.post("/savings/goals", async (req, reply) => {
    const g = await ctx.prisma.savingsGoal.create({ data: goalData(GoalInput.parse(req.body)), include: { contributions: true } });
    await audit(ctx, "create", "savingsGoal", g.id);
    return reply.code(201).send(goalView(g, today()));
  });

  app.get("/savings/goals/:id", async (req) => {
    const g = await loadGoal((req.params as { id: string }).id);
    return { ...goalView(g, today()), contributions: toJson(g.contributions) };
  });

  app.patch("/savings/goals/:id", async (req) => {
    const old = await loadGoal((req.params as { id: string }).id);
    const b = z.object({ archived: z.boolean().optional() }).passthrough().parse(req.body);
    const { archived, ...rest } = b;
    const merged = GoalInput.parse({
      name: old.name, kind: old.kind, targetAmount: Number(old.targetAmount), targetDate: fromDate(old.targetDate), openingAmount: Number(old.openingAmount),
      monthlyContribution: Number(old.monthlyContribution), expectedAnnualRatePct: old.expectedAnnualRatePct?.toNumber() ?? null, startMonth: ymOf(old.startMonth), notes: old.notes, ...rest,
    });
    const g = await ctx.prisma.savingsGoal.update({
      where: { id: old.id }, data: { ...goalData(merged), ...(archived === undefined ? {} : { archivedAt: archived ? ctx.now() : null }) }, include: { contributions: true },
    });
    await audit(ctx, "update", "savingsGoal", g.id);
    return goalView(g, today());
  });

  app.post("/savings/goals/:id/contributions", async (req, reply) => {
    const g = await loadGoal((req.params as { id: string }).id);
    const b = z.object({ month: ymo.optional(), amount: z.number().int().refine((v) => v !== 0 && Math.abs(v) <= 1e13, "enter a non-zero amount"), note: opt(z.string().max(200)) }).parse(req.body);
    const c = await ctx.prisma.goalContribution.create({ data: { goalId: g.id, month: toDate(`${b.month ?? today().slice(0, 7)}-01`), amount: BigInt(b.amount), note: b.note ?? null } });
    await audit(ctx, "create", "goalContribution", c.id);
    return reply.code(201).send(toJson(c));
  });

  app.delete("/savings/contributions/:id", async (req, reply) => {
    const id = (req.params as { id: string }).id;
    if (!(await ctx.prisma.goalContribution.findUnique({ where: { id } }))) throw new HttpError(404, "Contribution not found");
    await ctx.prisma.goalContribution.delete({ where: { id } });
    await audit(ctx, "delete", "goalContribution", id);
    return reply.code(204).send();
  });

  // ---------- Investments ----------
  const invData = (b: z.infer<typeof InvestmentInput>) => ({
    name: b.name, kind: b.kind, institution: b.institution ?? null, investedAmount: BigInt(b.investedAmount), currentValue: BigInt(b.currentValue),
    valueAsOf: toDate(b.valueAsOf ?? today()), annualRatePct: b.annualRatePct ?? null, startDate: b.startDate ? toDate(b.startDate) : null,
    maturityDate: b.maturityDate ? toDate(b.maturityDate) : null, maturityAmount: big(b.maturityAmount), monthlyAmount: big(b.monthlyAmount), notes: b.notes ?? null,
  });
  const loadInv = async (id: string) => {
    const i = await ctx.prisma.investment.findFirst({ where: { id, deletedAt: null } });
    if (!i) throw new HttpError(404, "Investment not found");
    return i;
  };

  app.get("/savings/investments", async () => (await ctx.prisma.investment.findMany({ where: { deletedAt: null, closedAt: null }, orderBy: { createdAt: "asc" } })).map((i) => investmentView(i, today())));

  app.post("/savings/investments", async (req, reply) => {
    const b = InvestmentInput.parse(req.body);
    const i = await ctx.prisma.investment.create({ data: invData(b) });
    await ctx.prisma.investmentValue.create({ data: { investmentId: i.id, asOf: i.valueAsOf, value: i.currentValue } });
    await syncInvestmentReminder(ctx, i);
    await audit(ctx, "create", "investment", i.id);
    return reply.code(201).send(investmentView(i, today()));
  });

  app.get("/savings/investments/:id", async (req) => {
    const i = await loadInv((req.params as { id: string }).id);
    const values = await ctx.prisma.investmentValue.findMany({ where: { investmentId: i.id }, orderBy: { asOf: "desc" }, take: 120 });
    return { ...investmentView(i, today()), history: toJson(values) };
  });

  app.patch("/savings/investments/:id", async (req) => {
    const old = await loadInv((req.params as { id: string }).id);
    const b = z.object({ closed: z.boolean().optional() }).passthrough().parse(req.body);
    const { closed, ...rest } = b;
    const merged = InvestmentInput.parse({
      name: old.name, kind: old.kind, institution: old.institution, investedAmount: Number(old.investedAmount), currentValue: Number(old.currentValue), valueAsOf: fromDate(old.valueAsOf),
      annualRatePct: old.annualRatePct?.toNumber() ?? null, startDate: fromDate(old.startDate), maturityDate: fromDate(old.maturityDate),
      maturityAmount: old.maturityAmount === null ? null : Number(old.maturityAmount), monthlyAmount: old.monthlyAmount === null ? null : Number(old.monthlyAmount), notes: old.notes, ...rest,
    });
    const i = await ctx.prisma.investment.update({ where: { id: old.id }, data: { ...invData(merged), ...(closed === undefined ? {} : { closedAt: closed ? ctx.now() : null }) } });
    await syncInvestmentReminder(ctx, i);
    await audit(ctx, "update", "investment", i.id);
    return investmentView(i, today());
  });

  /** Record today's value. Keeps the history so growth can be seen; one value per date. */
  app.post("/savings/investments/:id/value", async (req) => {
    const old = await loadInv((req.params as { id: string }).id);
    const b = z.object({ value: paise, asOf: ymd.optional() }).parse(req.body);
    const asOf = b.asOf ?? today();
    if (asOf > today()) throw new HttpError(400, "The date cannot be in the future");
    await ctx.prisma.investmentValue.upsert({
      where: { investmentId_asOf: { investmentId: old.id, asOf: toDate(asOf) } },
      create: { investmentId: old.id, asOf: toDate(asOf), value: BigInt(b.value) }, update: { value: BigInt(b.value) },
    });
    // Only the newest reading becomes the current value.
    const newest = await ctx.prisma.investmentValue.findFirstOrThrow({ where: { investmentId: old.id }, orderBy: { asOf: "desc" } });
    const i = await ctx.prisma.investment.update({ where: { id: old.id }, data: { currentValue: newest.value, valueAsOf: newest.asOf } });
    await audit(ctx, "value", "investment", i.id);
    return investmentView(i, today());
  });

  app.delete("/savings/investments/:id", async (req, reply) => {
    const old = await loadInv((req.params as { id: string }).id);
    const i = await ctx.prisma.investment.update({ where: { id: old.id }, data: { deletedAt: ctx.now() } });
    await syncInvestmentReminder(ctx, i);
    return reply.code(204).send();
  });

  // ---------- Summary ----------
  app.get("/savings/summary", async () => savingsSummary(ctx));
}

export async function savingsSummary(ctx: Ctx) {
  const t = todayIn(ctx.env.TIMEZONE, ctx.now());
  const [inv, goals] = await Promise.all([
    ctx.prisma.investment.findMany({ where: { deletedAt: null, closedAt: null } }),
    ctx.prisma.savingsGoal.findMany({ where: { archivedAt: null }, include: { contributions: true }, orderBy: { createdAt: "asc" } }),
  ]);
  const views = inv.map((i) => investmentView(i, t));
  const invested = inv.reduce((s, i) => s + Number(i.investedAmount), 0);
  const value = inv.reduce((s, i) => s + Number(i.currentValue), 0);
  const byKind: Record<string, number> = {};
  for (const i of inv) byKind[i.kind] = (byKind[i.kind] ?? 0) + Number(i.currentValue);
  const gv = goals.map((g) => ({ g, v: goalView(g, t) }));
  return {
    totalInvested: invested, totalValue: value, gain: value - invested, gainPct: invested > 0 ? Math.round(((value - invested) / invested) * 1000) / 10 : null,
    byKind, staleCount: views.filter((v) => v.stale).length,
    plannedMonthlyContributions: goals.reduce((s, g) => s + Number(g.monthlyContribution), 0),
    goals: gv.map(({ g, v }) => ({ id: g.id, name: g.name, progressPct: v.progressPct, current: v.current, target: Number(g.targetAmount), status: v.status })),
  };
}

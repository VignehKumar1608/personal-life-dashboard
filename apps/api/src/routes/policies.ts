import type { FastifyInstance } from "fastify";
import type { InsurancePolicy, Prisma } from "@prisma/client";
import { z } from "zod";
import { audit, HttpError, type Ctx } from "../app.js";
import { mask } from "../lib/crypto.js";
import { big, toJson } from "../lib/serialize.js";
import { toDate } from "../lib/dates.js";
import { syncPolicyReminders } from "../reminders.js";

const paise = z.number().int().nonnegative();
const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const PolicyInput = z.object({
  name: z.string().min(1),
  provider: z.string().min(1),
  category: z.enum(["HEALTH", "TERM_LIFE", "VEHICLE", "HOME", "PERSONAL_ACCIDENT", "OTHER"]),
  policyNumber: z.string().nullish(),
  policyholder: z.string().nullish(),
  insuredMembers: z.array(z.string()).default([]),
  coverAmount: paise.nullish(),
  premiumAmount: paise.nullish(),
  premiumFrequency: z.enum(["monthly", "quarterly", "half_yearly", "yearly", "single"]).nullish(),
  startDate: ymd.nullish(),
  renewalDate: ymd.nullish(),
  expiryDate: ymd.nullish(),
  maturityDate: ymd.nullish(),
  policyTermYears: z.number().int().positive().nullish(),
  premiumTermYears: z.number().int().positive().nullish(),
  nominee: z.string().nullish(),
  customerCare: z.string().nullish(),
  claimProcedure: z.string().nullish(),
  waitingPeriods: z.string().nullish(),
  exclusions: z.string().nullish(),
  reminderOffsets: z.array(z.number().int().min(-30).max(365)).optional(),
});

function policyData(ctx: Ctx, p: Partial<z.infer<typeof PolicyInput>>) {
  const date = (v: string | null | undefined) => (v === undefined ? undefined : v === null ? null : toDate(v));
  const { policyNumber, nominee, ...rest } = p;
  return {
    ...rest,
    coverAmount: big(p.coverAmount),
    premiumAmount: big(p.premiumAmount),
    startDate: date(p.startDate),
    renewalDate: date(p.renewalDate),
    expiryDate: date(p.expiryDate),
    maturityDate: date(p.maturityDate),
    ...(policyNumber !== undefined ? { policyNumberEnc: ctx.cipher.encrypt(policyNumber) } : {}),
    ...(nominee !== undefined ? { nomineeEnc: ctx.cipher.encrypt(nominee) } : {}),
  };
}

function policyOut(ctx: Ctx, p: InsurancePolicy) {
  return {
    ...(toJson(p) as object),
    policyNumberMasked: mask(ctx.cipher.decrypt(p.policyNumberEnc)),
    hasNominee: !!p.nomineeEnc,
    coverageNote: p.category === "HEALTH" ? "Cover shown here is not a guarantee that a claim will be approved." : null,
  };
}

async function getPolicy(ctx: Ctx, id: string) {
  const p = await ctx.prisma.insurancePolicy.findFirst({ where: { id, deletedAt: null } });
  if (!p) throw new HttpError(404, "Policy not found");
  return p;
}

export async function policyRoutes(app: FastifyInstance, ctx: Ctx) {
  app.get("/policies", async () => {
    const rows = await ctx.prisma.insurancePolicy.findMany({ where: { deletedAt: null }, orderBy: [{ renewalDate: { sort: "asc", nulls: "last" } }] });
    return rows.map((p) => policyOut(ctx, p));
  });

  app.get("/policies/:id", async (req) => {
    const p = await getPolicy(ctx, (req.params as { id: string }).id);
    const premiums = await ctx.prisma.premiumPayment.findMany({ where: { policyId: p.id }, orderBy: { dueDate: "desc" } });
    const claims = await ctx.prisma.insuranceClaim.findMany({ where: { policyId: p.id }, orderBy: { date: "desc" } });
    return { ...policyOut(ctx, p), premiums: toJson(premiums), claims: toJson(claims) };
  });

  /** Full policy number and nominee details. Audited. */
  app.get("/policies/:id/sensitive", async (req) => {
    const p = await getPolicy(ctx, (req.params as { id: string }).id);
    await audit(ctx, "reveal", "policy.sensitive", p.id);
    return { policyNumber: ctx.cipher.decrypt(p.policyNumberEnc), nominee: ctx.cipher.decrypt(p.nomineeEnc) };
  });

  app.post("/policies", async (req, reply) => {
    const b = PolicyInput.parse(req.body);
    const p = await ctx.prisma.insurancePolicy.create({ data: policyData(ctx, b) as Prisma.InsurancePolicyCreateInput });
    await audit(ctx, "create", "policy", p.id);
    await syncPolicyReminders(ctx, p);
    return reply.code(201).send(policyOut(ctx, p));
  });

  app.patch("/policies/:id", async (req) => {
    const existing = await getPolicy(ctx, (req.params as { id: string }).id);
    const b = PolicyInput.partial().parse(req.body);
    const p = await ctx.prisma.insurancePolicy.update({ where: { id: existing.id }, data: policyData(ctx, b) as Prisma.InsurancePolicyUpdateInput });
    await audit(ctx, "update", "policy", p.id, { fields: Object.keys(b) });
    await syncPolicyReminders(ctx, p);
    return policyOut(ctx, p);
  });

  app.delete("/policies/:id", async (req, reply) => {
    const existing = await getPolicy(ctx, (req.params as { id: string }).id);
    const p = await ctx.prisma.insurancePolicy.update({ where: { id: existing.id }, data: { deletedAt: ctx.now() } });
    await audit(ctx, "delete", "policy", p.id);
    await syncPolicyReminders(ctx, p);
    return reply.code(204).send();
  });

  /**
   * Record a premium. When it is paid and nextRenewalDate is given, the policy moves to the
   * next term and its reminders are rebuilt, so no "overdue" reminder fires for a paid renewal.
   */
  app.post("/policies/:id/premiums", async (req, reply) => {
    const p = await getPolicy(ctx, (req.params as { id: string }).id);
    const b = z.object({
      dueDate: ymd, paidDate: ymd.nullish(), amount: paise, status: z.enum(["PENDING", "PAID", "OVERDUE"]).default("PAID"),
      nextRenewalDate: ymd.nullish(),
    }).parse(req.body);
    const premium = await ctx.prisma.premiumPayment.upsert({
      where: { policyId_dueDate: { policyId: p.id, dueDate: toDate(b.dueDate) } },
      create: { policyId: p.id, dueDate: toDate(b.dueDate), paidDate: b.paidDate ? toDate(b.paidDate) : null, amount: BigInt(b.amount), status: b.status },
      update: { paidDate: b.paidDate ? toDate(b.paidDate) : null, amount: BigInt(b.amount), status: b.status },
    });
    if (b.status === "PAID") {
      const updated = await ctx.prisma.insurancePolicy.update({
        where: { id: p.id },
        data: b.nextRenewalDate ? { renewalDate: toDate(b.nextRenewalDate) } : { renewalDate: null },
      });
      await syncPolicyReminders(ctx, updated);
    }
    await audit(ctx, "premium", "policy", p.id, { dueDate: b.dueDate, status: b.status });
    return reply.code(201).send(toJson(premium));
  });

  app.post("/policies/:id/claims", async (req, reply) => {
    const p = await getPolicy(ctx, (req.params as { id: string }).id);
    const b = z.object({ date: ymd, amount: paise.nullish(), status: z.string().min(1), notes: z.string().nullish() }).parse(req.body);
    const c = await ctx.prisma.insuranceClaim.create({ data: { policyId: p.id, date: toDate(b.date), amount: big(b.amount) ?? null, status: b.status, notes: b.notes ?? null } });
    return reply.code(201).send(toJson(c));
  });
}

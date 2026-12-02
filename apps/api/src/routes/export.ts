import type { FastifyInstance } from "fastify";
import { audit, type Ctx } from "../app.js";
import { toJson } from "../lib/serialize.js";

/** Full JSON export of the owner's data, with encrypted fields decrypted. Audited. */
export async function exportRoutes(app: FastifyInstance, ctx: Ctx) {
  app.get("/export", async (_req, reply) => {
    const p = ctx.prisma;
    const [debts, payments, rateChanges, disbursements, accounts, txns, rules, planned, policies, premiums, claims, reminders, plans] = await Promise.all([
      p.debt.findMany(), p.debtPayment.findMany(), p.debtRateChange.findMany(), p.debtDisbursement.findMany(),
      p.account.findMany({ include: { creditCard: { include: { statements: true } } } }), p.transaction.findMany(),
      p.recurringRule.findMany(), p.plannedCashItem.findMany(), p.insurancePolicy.findMany(), p.premiumPayment.findMany(),
      p.insuranceClaim.findMany(), p.reminder.findMany(), p.payoffPlan.findMany(),
    ]);
    await audit(ctx, "export", "all");
    const body = {
      exportedAt: ctx.now().toISOString(),
      moneyUnit: "paise",
      debts: debts.map((d) => ({ ...(toJson(d) as object), accountNumber: ctx.cipher.decrypt(d.accountNumberEnc) })),
      debtPayments: toJson(payments),
      debtRateChanges: toJson(rateChanges),
      debtDisbursements: toJson(disbursements),
      accounts: toJson(accounts),
      transactions: toJson(txns),
      recurringRules: toJson(rules),
      plannedCashItems: toJson(planned),
      insurancePolicies: policies.map((x) => ({ ...(toJson(x) as object), policyNumber: ctx.cipher.decrypt(x.policyNumberEnc), nominee: ctx.cipher.decrypt(x.nomineeEnc) })),
      premiumPayments: toJson(premiums),
      insuranceClaims: toJson(claims),
      reminders: toJson(reminders),
      payoffPlans: toJson(plans),
    };
    reply.header("content-disposition", `attachment; filename="pld-export-${ctx.now().toISOString().slice(0, 10)}.json"`);
    return body;
  });
}

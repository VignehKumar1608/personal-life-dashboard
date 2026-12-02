/**
 * Imports debts from a local JSON file (never commit that file: it holds real figures).
 * Usage: DEBTS_FILE=D:\path\debts.json pnpm --filter @pld/api debts:import
 * The file is an array of debt objects as accepted by POST /debts (amounts in paise, dates as YYYY-MM-DD).
 * It refuses to run if any debts already exist, so it cannot create duplicates.
 */
import { readFileSync } from "node:fs";
import { z } from "zod";
import { buildApp } from "../src/app.js";
import { loadDotEnv, loadEnv } from "../src/env.js";
import { createDebt, DebtInput } from "../src/routes/debts.js";

loadDotEnv();
const file = process.env.DEBTS_FILE;
if (!file) {
  console.error("Set DEBTS_FILE to the path of your debts JSON file.");
  process.exit(1);
}
const debts = z.array(DebtInput).parse(JSON.parse(readFileSync(file, "utf8")));
const { app, ctx } = await buildApp({ env: loadEnv() });
const existing = await ctx.prisma.debt.count({ where: { deletedAt: null } });
if (existing > 0) {
  console.error(`${existing} debts already exist. Delete them in the app first, or add the rest by hand.`);
  process.exit(1);
}
for (const d of debts) {
  await createDebt(ctx, d);
  console.log("Added:", d.name);
}
await app.close();
console.log(`Done. ${debts.length} debts imported.`);

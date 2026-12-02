import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgresql://pld:pld@localhost:5432/pld_test";

export default function setup() {
  const dbDir = fileURLToPath(new URL("../../../packages/db", import.meta.url));
  execSync("npx prisma migrate deploy", { cwd: dbDir, env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL }, stdio: "pipe" });
}

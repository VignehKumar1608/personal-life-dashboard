import { randomBytes } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PrismaClient } from "@prisma/client";
import { buildApp } from "../src/app.js";
import { loadEnv } from "../src/env.js";
import { hashPassword } from "../src/lib/crypto.js";
import type { LlmClient } from "../src/advisor/advisor.js";
import type { Notifier } from "../src/notify.js";
import { TEST_DATABASE_URL } from "./global-setup.js";

export const OWNER = { email: "owner@example.com", password: "correct horse battery staple" };

/** Fixed clock: 2027-01-10 10:00 IST. */
export const NOW = new Date("2027-01-10T04:30:00.000Z");

const prisma = new PrismaClient({ datasourceUrl: TEST_DATABASE_URL });
const passwordHash = hashPassword(OWNER.password);

export async function resetDb() {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(", ")} CASCADE`);
}

export async function setup(opts: { totpSecretEnc?: Buffer; now?: () => Date; notifier?: Notifier; llm?: LlmClient; env?: Record<string, string> } = {}) {
  await resetDb();
  const env = loadEnv({
    DATABASE_URL: TEST_DATABASE_URL,
    DATA_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
    COOKIE_SECURE: "false",
    WEB_ORIGIN: "http://localhost:3000",
    DOCUMENT_STORAGE_DIR: mkdtempSync(join(tmpdir(), "pld-docs-")),
    ...opts.env,
  });
  const clock = { now: NOW };
  const { app, ctx } = await buildApp({ env, prisma, now: opts.now ?? (() => clock.now), notifier: opts.notifier, llm: opts.llm });
  await prisma.owner.create({ data: { email: OWNER.email, displayName: "Owner", passwordHash: await passwordHash, totpSecretEnc: opts.totpSecretEnc ?? null } });

  let cookie = "";
  const call = async (method: string, url: string, payload?: unknown) => {
    const res = await app.inject({ method: method as "GET", url, payload: payload as object, headers: cookie ? { cookie } : {} });
    return { status: res.statusCode, body: res.body ? safeJson(res.body) : null, headers: res.headers };
  };
  const login = async () => {
    const res = await app.inject({ method: "POST", url: "/auth/login", payload: OWNER });
    const set = res.headers["set-cookie"];
    cookie = (Array.isArray(set) ? set[0]! : set!).split(";")[0]!;
    return res;
  };
  return { app, ctx, prisma, call, login, clock, cookie: () => cookie };
}

function safeJson(s: string) {
  try {
    return JSON.parse(s);
  } catch {
    return s;
  }
}

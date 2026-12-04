import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from "fastify";
import cookie from "@fastify/cookie";
import { PrismaClient } from "@prisma/client";
import { ZodError } from "zod";
import type { Env } from "./env.js";
import { FieldCipher } from "./lib/crypto.js";
import { authRoutes, SESSION_COOKIE, sessionOwner } from "./routes/auth.js";
import { debtRoutes } from "./routes/debts.js";
import { policyRoutes } from "./routes/policies.js";
import { reminderRoutes } from "./routes/reminders.js";
import { cashRoutes } from "./routes/cash.js";
import { dashboardRoutes } from "./routes/dashboard.js";
import { exportRoutes } from "./routes/export.js";
import { deviceRoutes } from "./routes/devices.js";
import { savingsRoutes } from "./routes/savings.js";
import { healthRoutes } from "./routes/health.js";
import { careerRoutes } from "./routes/career.js";
import { knowledgeRoutes } from "./routes/knowledge.js";
import { assistantRoutes } from "./routes/assistant.js";
import { reportRoutes } from "./routes/reports.js";
import { taskRoutes } from "./routes/tasks.js";
import { commitmentRoutes } from "./routes/commitments.js";
import { documentRoutes } from "./routes/documents.js";
import { DiskBackend, FileStore } from "./lib/files.js";
import { S3Backend } from "./lib/s3.js";
import { advisorRoutes } from "./routes/advisor.js";
import type { LlmClient } from "./advisor/advisor.js";
import { constructionRoutes } from "./routes/construction.js";
import { CompositeNotifier, FcmNotifier, WebPushNotifier, type Notifier } from "./notify.js";

export interface Ctx {
  prisma: PrismaClient;
  env: Env;
  cipher: FieldCipher;
  /** Injectable clock for tests. */
  now: () => Date;
  files: FileStore;
}

declare module "fastify" {
  interface FastifyRequest {
    ownerId?: string;
  }
}

export class HttpError extends Error {
  constructor(public status: number, message: string, public details?: unknown) {
    super(message);
  }
}

const PUBLIC = new Set(["/health", "/auth/login"]);

export async function buildApp(opts: { env: Env; prisma?: PrismaClient; now?: () => Date; notifier?: Notifier; llm?: LlmClient }): Promise<{ app: FastifyInstance; ctx: Ctx; notifier: Notifier }> {
  const ctx: Ctx = {
    env: opts.env,
    prisma: opts.prisma ?? new PrismaClient({ datasourceUrl: opts.env.DATABASE_URL }),
    cipher: new FieldCipher(opts.env.DATA_ENCRYPTION_KEY),
    now: opts.now ?? (() => new Date()),
    files: undefined as unknown as FileStore,
  };
  const e = opts.env;
  // Pasted values often carry spaces, line breaks or quotes; none belong in a key.
  const clean = (v?: string) => v?.trim().replace(/^["']+|["']+$/g, "").trim();
  const s3 = { endpoint: clean(e.S3_ENDPOINT), bucket: clean(e.S3_BUCKET), accessKeyId: clean(e.S3_ACCESS_KEY_ID), secretAccessKey: clean(e.S3_SECRET_ACCESS_KEY), region: clean(e.S3_REGION) ?? "auto" };
  const backend = s3.endpoint && s3.bucket && s3.accessKeyId && s3.secretAccessKey
    ? new S3Backend({ endpoint: s3.endpoint, bucket: s3.bucket, accessKeyId: s3.accessKeyId, secretAccessKey: s3.secretAccessKey, region: s3.region })
    : new DiskBackend(e.DOCUMENT_STORAGE_DIR);
  ctx.files = new FileStore(backend, (b) => ctx.cipher.encryptBytes(b), (b) => ctx.cipher.decryptBytes(b));
  const notifier = opts.notifier ?? new CompositeNotifier({ web: new WebPushNotifier(opts.env), android: opts.env.FCM_SERVICE_ACCOUNT_JSON ? FcmNotifier.fromJson(opts.env.FCM_SERVICE_ACCOUNT_JSON) : opts.env.FCM_SERVICE_ACCOUNT_FILE ? FcmNotifier.fromFile(opts.env.FCM_SERVICE_ACCOUNT_FILE) : undefined });
  // Request lines (method, path, status, time) go to the host log so a failed upload can be traced. Secrets are redacted; off under tests.
  const app = Fastify({
    logger: process.env.NODE_ENV === "test" ? false : { level: process.env.LOG_LEVEL ?? "info", redact: ["req.headers.authorization", "req.headers.cookie", "res.headers[\"set-cookie\"]"] },
    bodyLimit: 1_000_000,
  });
  await app.register(cookie);

  // Same-origin web app only: reject cross-site requests that carry the cookie.
  app.addHook("onRequest", async (req: FastifyRequest, reply: FastifyReply) => {
    const origin = req.headers.origin;
    if (origin && origin !== ctx.env.WEB_ORIGIN) return reply.code(403).send({ error: "Origin not allowed" });
    const path = req.url.split("?")[0]!;
    if (PUBLIC.has(path)) return;
    const bearer = /^Bearer (\S+)$/.exec(req.headers.authorization ?? "")?.[1];
    const ownerId = await sessionOwner(ctx, bearer ?? req.cookies[SESSION_COOKIE]);
    if (!ownerId) return reply.code(401).send({ error: "Not signed in" });
    req.ownerId = ownerId;
  });

  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof ZodError) return reply.code(400).send({ error: "Invalid input", issues: err.issues });
    if (err instanceof HttpError) return reply.code(err.status).send({ error: err.message, details: err.details });
    const status = (err as { statusCode?: number }).statusCode;
    if (status && status < 500) return reply.code(status).send({ error: err.message });
    console.error(err);
    return reply.code(500).send({ error: "Internal error" });
  });

  app.get("/health", async () => ({ ok: true }));
  await authRoutes(app, ctx);
  await debtRoutes(app, ctx);
  await policyRoutes(app, ctx);
  await reminderRoutes(app, ctx);
  await cashRoutes(app, ctx);
  await dashboardRoutes(app, ctx);
  await exportRoutes(app, ctx);
  await deviceRoutes(app, ctx, notifier);
  await constructionRoutes(app, ctx);
  await advisorRoutes(app, ctx, { client: opts.llm });
  await documentRoutes(app, ctx, { client: opts.llm });
  await taskRoutes(app, ctx);
  await commitmentRoutes(app, ctx);
  await savingsRoutes(app, ctx);
  await healthRoutes(app, ctx);
  await careerRoutes(app, ctx);
  await knowledgeRoutes(app, ctx);
  await assistantRoutes(app, ctx, { client: opts.llm });
  await reportRoutes(app, ctx);
  return { app, ctx, notifier };
}

export async function audit(ctx: Ctx, action: string, entity: string, entityId?: string, details: object = {}) {
  await ctx.prisma.auditLog.create({ data: { actor: "owner", action, entity, entityId, details } });
}

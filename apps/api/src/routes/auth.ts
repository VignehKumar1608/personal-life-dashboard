import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { audit, HttpError, type Ctx } from "../app.js";
import { newToken, sha256, verifyPassword, verifyTotp } from "../lib/crypto.js";

export const SESSION_COOKIE = "pld_session";
const SESSION_DAYS = 30;
const MAX_FAILURES = 5;
const LOCK_MS = 15 * 60_000;

export async function sessionOwner(ctx: Ctx, token: string | undefined): Promise<string | null> {
  if (!token) return null;
  const s = await ctx.prisma.session.findUnique({ where: { tokenHash: sha256(token) } });
  if (!s || s.revokedAt || s.expiresAt <= ctx.now()) return null;
  return s.ownerId;
}

const Login = z.object({ email: z.string().email(), password: z.string().min(1), totp: z.string().regex(/^\d{6}$/).optional(), client: z.enum(["web", "mobile"]).default("web") });

export async function authRoutes(app: FastifyInstance, ctx: Ctx) {
  // Single owner, single process: an in-memory lockout per app instance is enough.
  const failures = { count: 0, until: 0 };

  app.post("/auth/login", async (req, reply) => {
    const now = ctx.now().getTime();
    if (failures.until > now) throw new HttpError(429, "Too many attempts. Try again later.");
    const body = Login.parse(req.body);
    const owner = await ctx.prisma.owner.findUnique({ where: { email: body.email.toLowerCase() } });
    let ok = !!owner?.passwordHash && (await verifyPassword(body.password, owner.passwordHash));
    if (ok && owner!.totpSecretEnc) {
      const secret = ctx.cipher.decrypt(owner!.totpSecretEnc)!;
      ok = !!body.totp && verifyTotp(secret, body.totp, now);
    }
    if (!ok || !owner) {
      failures.count += 1;
      if (failures.count >= MAX_FAILURES) {
        failures.until = now + LOCK_MS;
        failures.count = 0;
      }
      throw new HttpError(401, "Wrong email, password or code");
    }
    failures.count = 0;
    const token = newToken();
    const expiresAt = new Date(now + SESSION_DAYS * 86_400_000);
    await ctx.prisma.session.create({
      data: { ownerId: owner.id, tokenHash: sha256(token), expiresAt, userAgent: req.headers["user-agent"]?.slice(0, 200) },
    });
    await audit(ctx, "login", "session");
    // The Android app keeps the token in secure storage and sends it as a bearer header.
    if (body.client === "mobile") return { ok: true, token, expiresAt: expiresAt.toISOString() };
    reply.setCookie(SESSION_COOKIE, token, {
      httpOnly: true, sameSite: "strict", secure: ctx.env.COOKIE_SECURE, path: "/", expires: expiresAt,
    });
    return { ok: true };
  });

  app.post("/auth/logout", async (req, reply) => {
    const token = /^Bearer (\S+)$/.exec(req.headers.authorization ?? "")?.[1] ?? req.cookies[SESSION_COOKIE];
    if (token) await ctx.prisma.session.updateMany({ where: { tokenHash: sha256(token) }, data: { revokedAt: ctx.now() } });
    reply.clearCookie(SESSION_COOKIE, { path: "/" });
    return { ok: true };
  });

  app.get("/auth/me", async (req) => {
    const o = await ctx.prisma.owner.findUniqueOrThrow({ where: { id: req.ownerId! } });
    return { id: o.id, displayName: o.displayName, email: o.email, timezone: o.timezone, currency: o.currency, settings: o.settings, totpEnabled: !!o.totpSecretEnc };
  });

  /** The name shown in the app (greeting and avatar). */
  app.patch("/auth/profile", async (req) => {
    const b = z.object({ displayName: z.string().trim().min(1).max(60) }).parse(req.body);
    const o = await ctx.prisma.owner.update({ where: { id: req.ownerId! }, data: { displayName: b.displayName } });
    return { displayName: o.displayName };
  });

  /** Dashboard layout, theme, opening cash and similar preferences. Shallow-merged. */
  app.patch("/auth/settings", async (req) => {
    const patch = z.record(z.unknown()).parse(req.body);
    const o = await ctx.prisma.owner.findUniqueOrThrow({ where: { id: req.ownerId! } });
    const settings = { ...(o.settings as object), ...patch };
    await ctx.prisma.owner.update({ where: { id: o.id }, data: { settings: settings as object } });
    return { settings };
  });
}

import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { base32Encode, totp } from "../src/lib/crypto.js";
import { NOW, OWNER, setup } from "./helpers.js";

describe("auth", () => {
  it("blocks every data route without a session", async () => {
    const t = await setup();
    for (const url of ["/debts", "/policies", "/dashboard/summary", "/export", "/auth/me"]) {
      expect((await t.call("GET", url)).status).toBe(401);
    }
    expect((await t.call("GET", "/health")).status).toBe(200);
  });

  it("logs in with an httpOnly strict cookie and logs out", async () => {
    const t = await setup();
    const res = await t.login();
    expect(res.statusCode).toBe(200);
    const cookie = String(res.headers["set-cookie"]);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Strict/i);
    expect((await t.call("GET", "/auth/me")).body.email).toBe(OWNER.email);
    await t.call("POST", "/auth/logout");
    expect((await t.call("GET", "/auth/me")).status).toBe(401);
  });

  it("lets the owner change the display name", async () => {
    const t = await setup();
    await t.login();
    const res = await t.call("PATCH", "/auth/profile", { displayName: "  Vicky " });
    expect(res.status).toBe(200);
    expect((await t.call("GET", "/auth/me")).body.displayName).toBe("Vicky");
    expect((await t.call("PATCH", "/auth/profile", { displayName: "   " })).status).toBe(400);
  });

  it("stores only a hash of the session token", async () => {
    const t = await setup();
    const res = await t.login();
    const token = String(res.headers["set-cookie"]).split(";")[0]!.split("=")[1]!;
    const s = await t.prisma.session.findFirstOrThrow();
    expect(s.tokenHash).not.toContain(token);
  });

  it("locks out after 5 wrong passwords", async () => {
    const t = await setup();
    for (let i = 0; i < 5; i++) {
      const r = await t.app.inject({ method: "POST", url: "/auth/login", payload: { ...OWNER, password: "wrong" } });
      expect(r.statusCode).toBe(401);
    }
    const r = await t.app.inject({ method: "POST", url: "/auth/login", payload: OWNER });
    expect(r.statusCode).toBe(429);
  });

  it("requires the authenticator code when TOTP is on", async () => {
    const secret = base32Encode(randomBytes(20));
    const t = await setup();
    await t.prisma.owner.updateMany({ data: { totpSecretEnc: t.ctx.cipher.encrypt(secret) } });
    const noCode = await t.app.inject({ method: "POST", url: "/auth/login", payload: OWNER });
    expect(noCode.statusCode).toBe(401);
    const ok = await t.app.inject({ method: "POST", url: "/auth/login", payload: { ...OWNER, totp: totp(secret, NOW.getTime()) } });
    expect(ok.statusCode).toBe(200);
  });

  it("rejects cross-origin requests", async () => {
    const t = await setup();
    const r = await t.app.inject({ method: "POST", url: "/auth/login", payload: OWNER, headers: { origin: "https://evil.example" } });
    expect(r.statusCode).toBe(403);
  });
});

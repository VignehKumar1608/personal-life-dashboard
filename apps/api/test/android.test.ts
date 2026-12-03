import { generateKeyPairSync } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { afterEach, describe, expect, it } from "vitest";
import { CompositeNotifier, FcmNotifier, type Notifier, type PushDevice } from "../src/notify.js";
import { runScheduler } from "../src/scheduler.js";
import { OWNER, setup } from "./helpers.js";

const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });

interface Hit { url: string; auth?: string; body: string }
let server: Server | null = null;
afterEach(() => new Promise<void>((r) => (server ? server.close(() => r()) : r())));

/** Local stand-in for Google's token endpoint and FCM. */
async function google(fcm: (hit: Hit) => { status: number; json: unknown }) {
  const hits: Hit[] = [];
  server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const hit = { url: req.url!, auth: req.headers.authorization, body: Buffer.concat(chunks).toString() };
    hits.push(hit);
    res.setHeader("content-type", "application/json");
    if (req.url === "/token") return res.end(JSON.stringify({ access_token: "ya29.test", expires_in: 3600 }));
    const r = fcm(hit);
    res.statusCode = r.status;
    res.end(JSON.stringify(r.json));
  });
  await new Promise<void>((r) => server!.listen(0, r));
  const base = `http://localhost:${(server.address() as { port: number }).port}`;
  const account = { project_id: "demo-project", client_email: "svc@demo.iam.example", private_key: privateKey, token_uri: `${base}/token` };
  return { hits, notifier: new FcmNotifier(account, { fcmBase: base }) };
}

const phone: PushDevice = { id: "d1", platform: "android", pushToken: "fcm-token-aaaaaaaaaaaaaaaaaaaa", subscription: null };
const payload = { title: "Loan due", body: "Due tomorrow", url: "/debts", tag: "r1:2027-01-11" };

describe("FCM notifier from pasted JSON", () => {
  it("accepts the key as text, including line breaks pasted as backslash-n", async () => {
    const g = await google(() => ({ status: 200, json: { name: "ok" } }));
    const account = { project_id: "demo-project", client_email: "svc@demo.iam.example", private_key: privateKey.replace(/\n/g, "\\n"), token_uri: "" };
    // Point it at the local stand-in: the same account as the helper, with the key mangled the way a settings page would.
    const base = `http://localhost:${(server!.address() as { port: number }).port}`;
    const n = FcmNotifier.fromJson(JSON.stringify({ ...account, token_uri: `${base}/token` }), { fcmBase: base });
    expect(await n.send(phone, payload)).toEqual({ ok: true });
  });
  it("rejects text that is not a service account key", () => {
    expect(() => FcmNotifier.fromJson("not json")).toThrow(/valid JSON/);
    expect(() => FcmNotifier.fromJson("{}")).toThrow(/service account/);
  });
});

describe("FCM notifier", () => {
  it("signs in to Google once and sends a high-priority message", async () => {
    const g = await google(() => ({ status: 200, json: { name: "projects/demo-project/messages/1" } }));
    expect(await g.notifier.send(phone, payload)).toEqual({ ok: true });
    expect(await g.notifier.send(phone, payload)).toEqual({ ok: true });
    expect(g.hits.filter((h) => h.url === "/token")).toHaveLength(1);
    const send = g.hits.filter((h) => h.url.endsWith("messages:send"));
    expect(send[0]!.url).toBe("/v1/projects/demo-project/messages:send");
    expect(send[0]!.auth).toBe("Bearer ya29.test");
    const m = JSON.parse(send[0]!.body).message;
    expect(m.token).toBe(phone.pushToken);
    expect(m.notification).toEqual({ title: "Loan due", body: "Due tomorrow" });
    expect(m.android.priority).toBe("HIGH");
    expect(m.data.url).toBe("/debts");
    // The JWT assertion is signed with the account key and names the messaging scope.
    const jwt = new URLSearchParams(g.hits[0]!.body).get("assertion")!;
    expect(JSON.parse(Buffer.from(jwt.split(".")[1]!, "base64url").toString()).scope).toContain("firebase.messaging");
  });

  it("treats an unregistered token as gone and other failures as temporary", async () => {
    const gone = await google(() => ({ status: 404, json: { error: { status: "NOT_FOUND", message: "Requested entity was not found.", details: [{ errorCode: "UNREGISTERED" }] } } }));
    expect(await gone.notifier.send(phone, payload)).toMatchObject({ ok: false, gone: true });
    await new Promise<void>((r) => server!.close(() => r()));
    const down = await google(() => ({ status: 503, json: { error: { message: "unavailable" } } }));
    expect(await down.notifier.send(phone, payload)).toMatchObject({ ok: false, gone: false });
  });

  it("does not send to web devices, and the composite routes by platform", async () => {
    const g = await google(() => ({ status: 200, json: {} }));
    expect(await g.notifier.send({ ...phone, platform: "web" }, payload)).toMatchObject({ ok: false, gone: false });
    const web: Notifier = { enabled: true, send: async () => ({ ok: true }) };
    const both = new CompositeNotifier({ web, android: g.notifier });
    expect(both.enabled).toBe(true);
    expect(await both.send(phone, payload)).toEqual({ ok: true });
    expect(g.hits.some((h) => h.url.endsWith("messages:send"))).toBe(true);
    expect(await new CompositeNotifier({ web }).send(phone, payload)).toMatchObject({ ok: false, error: expect.stringContaining("android") });
    expect(new CompositeNotifier({ web: undefined }).enabled).toBe(false);
  });
});

describe("mobile sign-in and devices", () => {
  it("returns a bearer token for the app and accepts it without cookies", async () => {
    const t = await setup();
    const login = await t.app.inject({ method: "POST", url: "/auth/login", payload: { ...OWNER, client: "mobile" } });
    expect(login.statusCode).toBe(200);
    expect(login.headers["set-cookie"]).toBeUndefined();
    const { token } = login.json();
    const me = await t.app.inject({ method: "GET", url: "/auth/me", headers: { authorization: `Bearer ${token}` } });
    expect(me.statusCode).toBe(200);
    expect((await t.app.inject({ method: "GET", url: "/auth/me", headers: { authorization: "Bearer wrong" } })).statusCode).toBe(401);
    expect((await t.app.inject({ method: "POST", url: "/auth/logout", headers: { authorization: `Bearer ${token}` } })).statusCode).toBe(200);
    expect((await t.app.inject({ method: "GET", url: "/auth/me", headers: { authorization: `Bearer ${token}` } })).statusCode).toBe(401);
  });

  it("registers an Android token once and refreshes it", async () => {
    const t = await setup();
    await t.login();
    const body = { token: "fcm-token-aaaaaaaaaaaaaaaaaaaa", label: "Pixel" };
    const a = await t.call("POST", "/devices/android", body);
    const b = await t.call("POST", "/devices/android", body);
    expect(a.status).toBe(201);
    expect(b.body.id).toBe(a.body.id);
    expect((await t.call("GET", "/devices")).body).toEqual([expect.objectContaining({ platform: "android", label: "Pixel" })]);
    expect((await t.call("POST", "/devices/android", { token: "short" })).status).toBe(400);
  });

  it("delivers a due reminder to an Android phone and retires a dead token", async () => {
    const sent: PushDevice[] = [];
    let dead = false;
    const notifier: Notifier = { enabled: true, send: async (d) => { sent.push(d); return dead ? { ok: false, gone: true, error: "gone" } : { ok: true }; } };
    const t = await setup({ notifier });
    await t.login();
    await t.call("POST", "/devices/android", { token: "fcm-token-aaaaaaaaaaaaaaaaaaaa" });
    await t.call("POST", "/reminders", { title: "Pay card", dueAt: "2027-01-10", category: "personal", offsetsDays: [0], fireTime: "09:00" });
    await runScheduler(t.ctx, notifier);
    expect(sent.map((d) => d.platform)).toEqual(["android"]);

    dead = true;
    await t.call("POST", "/reminders", { title: "Pay rent", dueAt: "2027-01-10", category: "personal", offsetsDays: [0], fireTime: "09:00" });
    await runScheduler(t.ctx, notifier);
    expect((await t.call("GET", "/devices")).body).toEqual([]);
  });
});

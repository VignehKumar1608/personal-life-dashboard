import { createSign } from "node:crypto";
import { readFileSync } from "node:fs";
import webpush from "web-push";
import type { Env } from "./env.js";

export interface PushPayload {
  title: string;
  body: string;
  /** Opens this page when tapped. */
  url: string;
  /** Same tag replaces an earlier notification for the same reminder. */
  tag: string;
}

export interface PushDevice {
  id: string;
  platform: string;
  pushToken: string;
  subscription: unknown;
}

export type SendResult = { ok: true } | { ok: false; gone: boolean; error: string };

export interface Notifier {
  /** False when this notifier can't send at all (no keys configured). */
  readonly enabled: boolean;
  send(device: PushDevice, payload: PushPayload): Promise<SendResult>;
}

/** Web Push for browsers and installed web apps. Android (FCM) plugs in behind the same interface. */
export class WebPushNotifier implements Notifier {
  readonly enabled: boolean;
  constructor(env: Pick<Env, "VAPID_PUBLIC_KEY" | "VAPID_PRIVATE_KEY" | "VAPID_SUBJECT">) {
    this.enabled = !!(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY);
    if (this.enabled) webpush.setVapidDetails(env.VAPID_SUBJECT, env.VAPID_PUBLIC_KEY!, env.VAPID_PRIVATE_KEY!);
  }
  async send(device: PushDevice, payload: PushPayload): Promise<SendResult> {
    if (device.platform !== "web" || !device.subscription) return { ok: false, gone: false, error: "Unsupported device" };
    try {
      await webpush.sendNotification(device.subscription as webpush.PushSubscription, JSON.stringify(payload), { TTL: 60 * 60 * 12, urgency: "high" });
      return { ok: true };
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode;
      // 404/410: the browser dropped the subscription. Anything else may be temporary.
      return { ok: false, gone: status === 404 || status === 410, error: e instanceof Error ? e.message : String(e) };
    }
  }
}

interface ServiceAccount { project_id: string; client_email: string; private_key: string; token_uri?: string }

const b64url = (b: Buffer | string) => Buffer.from(b).toString("base64url");

/** Android push through Firebase Cloud Messaging HTTP v1, authenticated with a service account. */
export class FcmNotifier implements Notifier {
  readonly enabled = true;
  private token: { value: string; expires: number } | null = null;
  constructor(
    private readonly account: ServiceAccount,
    private readonly opts: { fcmBase?: string; now?: () => number } = {},
  ) {}

  static fromFile(path: string, opts?: ConstructorParameters<typeof FcmNotifier>[1]): FcmNotifier {
    return FcmNotifier.fromJson(readFileSync(path, "utf8"), opts);
  }

  static fromJson(text: string, opts?: ConstructorParameters<typeof FcmNotifier>[1]): FcmNotifier {
    let a: ServiceAccount;
    try { a = JSON.parse(text) as ServiceAccount; } catch { throw new Error("The Firebase service account key is not valid JSON"); }
    if (!a.project_id || !a.client_email || !a.private_key) throw new Error("This is not a Firebase service account key");
    // Pasted into a host's settings page, the key's line breaks often arrive as the two characters \n.
    return new FcmNotifier({ ...a, private_key: a.private_key.replace(/\\n/g, "\n") }, opts);
  }

  private async accessToken(): Promise<string> {
    const now = this.opts.now?.() ?? Date.now();
    if (this.token && this.token.expires > now + 60_000) return this.token.value;
    const uri = this.account.token_uri ?? "https://oauth2.googleapis.com/token";
    const iat = Math.floor(now / 1000);
    const claim = { iss: this.account.client_email, scope: "https://www.googleapis.com/auth/firebase.messaging", aud: uri, iat, exp: iat + 3600 };
    const unsigned = `${b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${b64url(JSON.stringify(claim))}`;
    const jwt = `${unsigned}.${b64url(createSign("RSA-SHA256").update(unsigned).sign(this.account.private_key))}`;
    const res = await fetch(uri, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: jwt }) });
    if (!res.ok) throw new Error(`Google sign-in for push failed (${res.status})`);
    const j = (await res.json()) as { access_token: string; expires_in: number };
    this.token = { value: j.access_token, expires: now + j.expires_in * 1000 };
    return j.access_token;
  }

  async send(device: PushDevice, payload: PushPayload): Promise<SendResult> {
    if (device.platform !== "android") return { ok: false, gone: false, error: "Unsupported device" };
    try {
      const base = this.opts.fcmBase ?? "https://fcm.googleapis.com";
      const res = await fetch(`${base}/v1/projects/${this.account.project_id}/messages:send`, {
        method: "POST",
        headers: { authorization: `Bearer ${await this.accessToken()}`, "content-type": "application/json" },
        body: JSON.stringify({
          message: {
            token: device.pushToken,
            notification: { title: payload.title, body: payload.body },
            data: { url: payload.url, tag: payload.tag },
            android: { priority: "HIGH", ttl: "43200s", notification: { tag: payload.tag, channel_id: "reminders" } },
          },
        }),
      });
      if (res.ok) return { ok: true };
      const body = (await res.json().catch(() => ({}))) as { error?: { status?: string; message?: string; details?: { errorCode?: string }[] } };
      const code = body.error?.details?.find((d) => d.errorCode)?.errorCode;
      // The app was uninstalled or the token rotated: it will never work again.
      const gone = res.status === 404 || code === "UNREGISTERED" || (res.status === 400 && body.error?.status === "INVALID_ARGUMENT" && /registration token/i.test(body.error.message ?? ""));
      if (res.status === 401) this.token = null;
      return { ok: false, gone, error: body.error?.message ?? `FCM ${res.status}` };
    } catch (e) {
      return { ok: false, gone: false, error: e instanceof Error ? e.message : String(e) };
    }
  }
}

/** Sends each device through the notifier for its platform. */
export class CompositeNotifier implements Notifier {
  constructor(private readonly byPlatform: Record<string, Notifier | undefined>) {}
  get enabled() {
    return Object.values(this.byPlatform).some((n) => n?.enabled);
  }
  async send(device: PushDevice, payload: PushPayload): Promise<SendResult> {
    const n = this.byPlatform[device.platform];
    if (!n?.enabled) return { ok: false, gone: false, error: `Push is not set up for ${device.platform}` };
    return n.send(device, payload);
  }
}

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

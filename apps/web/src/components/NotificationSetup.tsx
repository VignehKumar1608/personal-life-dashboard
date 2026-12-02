"use client";
import { useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { urlBase64ToUint8Array } from "@/lib/push";

type State = "checking" | "unsupported" | "not-configured" | "blocked" | "off" | "on";

/** Turns on push notifications for this browser or installed app. */
export function NotificationSetup() {
  const [state, setState] = useState<State>("checking");
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return setState("unsupported");
      try {
        await api("/push/public-key");
      } catch (e) {
        return setState(e instanceof ApiError && e.status === 404 ? "not-configured" : "off");
      }
      if (Notification.permission === "denied") return setState("blocked");
      const reg = await navigator.serviceWorker.getRegistration("/sw.js");
      setState((await reg?.pushManager.getSubscription()) ? "on" : "off");
    })().catch(() => setState("off"));
  }, []);

  const enable = async () => {
    setMessage(null);
    try {
      const { publicKey } = await api<{ publicKey: string }>("/push/public-key");
      if ((await Notification.requestPermission()) !== "granted") return setState("blocked");
      const reg = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      const sub =
        (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(publicKey) as BufferSource }));
      await api("/devices", { method: "POST", body: { subscription: sub.toJSON(), label: navigator.userAgent.slice(0, 60) } });
      setState("on");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Could not turn on notifications");
    }
  };

  const test = async () => {
    const r = await api<{ devices: number; sent: number }>("/push/test", { method: "POST" });
    setMessage(r.sent ? "Test sent. It should appear in a moment." : "Nothing was delivered. Try turning notifications off and on again.");
  };

  if (state === "checking") return null;
  return (
    <div className="card" style={{ marginBottom: 16 }}>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <div>
          <strong>Notifications on this device</strong>
          <div className="muted small">
            {state === "unsupported" && "This browser can't show push notifications. On iPhone, add the site to your Home Screen first."}
            {state === "not-configured" && "Push notifications aren't set up on the server yet. Reminders still show here in the app."}
            {state === "blocked" && "Notifications are blocked for this site. Allow them in your browser settings, then reload."}
            {state === "off" && "Get reminders on this device even when the app is closed."}
            {state === "on" && "On. Reminders will arrive even when the app is closed."}
          </div>
        </div>
        {state === "off" && <button className="primary" onClick={enable}>Turn on</button>}
        {state === "on" && <button onClick={test}>Send a test</button>}
      </div>
      {message && <p className="small" style={{ marginBottom: 0 }} role="status">{message}</p>}
    </div>
  );
}

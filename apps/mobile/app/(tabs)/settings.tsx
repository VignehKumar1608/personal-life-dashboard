import { useState } from "react";
import { Body, Button, Card, H, Muted, Screen } from "@/components/ui";
import { enablePush } from "@/lib/push";
import { useSession } from "@/lib/session";

export default function Settings() {
  const { api, signOut, serverUrl } = useSession();
  const [msg, setMsg] = useState<string | null>(null);

  const enable = async () => {
    const r = await enablePush(api);
    setMsg(r.ok ? "Notifications are on for this phone." : r.reason);
  };
  const test = async () => {
    try {
      const r = await api<{ devices: number; sent: number }>("/push/test", { method: "POST", body: {} });
      setMsg(r.sent > 0 ? "Sent. It should arrive in a few seconds." : "The server could not deliver it. Check its Firebase settings.");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Could not send");
    }
  };
  const out = async () => {
    await api("/auth/logout", { method: "POST", body: {} }).catch(() => undefined);
    await signOut();
  };

  return (
    <Screen>
      <Card>
        <H>Notifications</H>
        <Muted>Reminders reach this phone even when the app is closed.</Muted>
        <Button title="Turn on notifications" onPress={enable} />
        <Button kind="plain" title="Send a test" onPress={test} />
        {msg && <Body>{msg}</Body>}
      </Card>
      <Card>
        <H>Account</H>
        <Muted>Server: {serverUrl}</Muted>
        <Button kind="plain" title="Sign out" onPress={out} />
      </Card>
    </Screen>
  );
}

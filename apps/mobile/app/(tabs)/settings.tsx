import { useEffect, useState } from "react";
import { Body, Button, Card, H, Input, Muted, Screen } from "@/components/ui";
import { enablePush } from "@/lib/push";
import { useApi, useSession } from "@/lib/session";

export default function Settings() {
  const { api, signOut, serverUrl } = useSession();
  const [msg, setMsg] = useState<string | null>(null);
  const me = useApi<{ displayName: string | null }>("/auth/me");
  const [name, setName] = useState("");
  const [nameMsg, setNameMsg] = useState<string | null>(null);
  useEffect(() => { if (me.data?.displayName) setName(me.data.displayName); }, [me.data?.displayName]);
  const saveName = async () => {
    try {
      await api("/auth/profile", { method: "PATCH", body: { displayName: name } });
      await me.reload();
      setNameMsg("Saved. The new name shows on the dashboard.");
    } catch (e) {
      setNameMsg(e instanceof Error ? e.message : "Could not save");
    }
  };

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
        <H>Your name</H>
        <Input label="Name" value={name} onChangeText={setName} autoCapitalize="words" />
        <Button title="Save name" onPress={saveName} disabled={!name.trim()} />
        {nameMsg && <Body>{nameMsg}</Body>}
      </Card>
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

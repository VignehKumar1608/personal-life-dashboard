import { Stack } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { Body, Card, ErrorText, Input, Muted, Screen } from "@/components/ui";
import { formatDate } from "@/lib/format";
import { useApi, useSession } from "@/lib/session";

interface Row { id: string; title: string; tags: string[]; pinned: boolean; locked: boolean; updatedAt: string; snippet: string | null }
interface Note { id: string; title: string; body: string }

export default function Knowledge() {
  const [q, setQ] = useState("");
  const { data, error, loading, reload } = useApi<Row[]>(`/knowledge${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""}`);
  const { api } = useSession();
  const [open, setOpen] = useState<Note | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const show = async (id: string) => {
    if (open?.id === id) return setOpen(null);
    try { setOpen(await api<Note>(`/knowledge/${id}`)); setErr(null); } catch (e) { setErr(e instanceof Error ? e.message : "Could not open"); }
  };
  return (
    <Screen onRefresh={reload} refreshing={loading}>
      <Stack.Screen options={{ title: "Knowledge" }} />
      <Input label="Search notes" value={q} onChangeText={setQ} autoCapitalize="none" returnKeyType="search" />
      {(error || err) && <ErrorText>{err ?? error}</ErrorText>}
      {data?.length === 0 && <Muted>{q ? "No notes match." : "No notes yet."}</Muted>}
      {data?.map((n) => (
        <Pressable key={n.id} accessibilityRole="button" accessibilityLabel={n.title} onPress={() => show(n.id)}>
          <Card>
            <Body style={{ fontWeight: "600" }}>{n.pinned ? "📌 " : ""}{n.locked ? "🔒 " : ""}{n.title}</Body>
            {n.snippet ? <Muted>{n.snippet}</Muted> : null}
            {n.tags.length > 0 && <Muted>{n.tags.map((t) => `#${t}`).join(" ")}</Muted>}
            <Muted>{formatDate(n.updatedAt)}</Muted>
            {open?.id === n.id && <View style={{ marginTop: 6 }}><Body>{open.body || "(empty)"}</Body></View>}
          </Card>
        </Pressable>
      ))}
      <Muted>Write and edit notes on the web.</Muted>
    </Screen>
  );
}

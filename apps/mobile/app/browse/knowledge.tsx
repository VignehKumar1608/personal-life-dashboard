import { Stack } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { FormSheet, confirmDelete } from "@/components/form";
import { Body, Card, ErrorText, Input, LinkButton, Muted, PageHead, Pill, Row, Screen } from "@/components/ui";
import { useActions } from "@/lib/actions";
import { formatDate } from "@/lib/format";
import { NOTE_FIELDS } from "@/lib/modules";
import { useApi, useSession } from "@/lib/session";

interface NoteRow { id: string; title: string; tags: string[]; pinned: boolean; locked: boolean; updatedAt: string; snippet: string | null }
interface Note { id: string; title: string; body: string; tags: string[]; pinned: boolean; locked: boolean }

export default function Knowledge() {
  const [q, setQ] = useState("");
  const { data, error, loading, reload } = useApi<NoteRow[]>(`/knowledge${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""}`);
  const { api } = useSession();
  const { error: actionError, run } = useActions(reload);
  const [open, setOpen] = useState<Note | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [editing, setEditing] = useState<Note | "new" | null>(null);

  const load = async (id: string): Promise<Note | null> => {
    try { setErr(null); return await api<Note>(`/knowledge/${id}`); } catch (e) { setErr(e instanceof Error ? e.message : "Could not open"); return null; }
  };
  const show = async (id: string) => setOpen(open?.id === id ? null : await load(id));
  const edit = async (id: string) => { const n = await load(id); if (n) setEditing(n); };

  return (
    <Screen onRefresh={reload} refreshing={loading}>
      <Stack.Screen options={{ title: "Knowledge" }} />
      <PageHead title="Knowledge" subtitle="Your notes. Lock one to store it encrypted." action={{ label: "Add", onPress: () => setEditing("new") }} />
      <Input label="Search notes" value={q} onChangeText={setQ} autoCapitalize="none" returnKeyType="search" />
      {(error || err || actionError) && <ErrorText>{actionError ?? err ?? error}</ErrorText>}
      {data?.length === 0 && <Muted>{q ? "No notes match." : "No notes yet."}</Muted>}
      {data?.map((n) => (
        <Card key={n.id}>
          <Pressable accessibilityRole="button" accessibilityLabel={n.title} onPress={() => show(n.id)} style={{ gap: 4 }}>
            <Row style={{ justifyContent: "flex-start", gap: 6 }}>
              <Body style={{ fontWeight: "600", flexShrink: 1 }}>{n.title}</Body>
              {n.pinned ? <Pill>Pinned</Pill> : null}{n.locked ? <Pill>Locked</Pill> : null}
            </Row>
            {n.snippet ? <Muted>{n.snippet}</Muted> : null}
            {n.tags.length > 0 && <Muted>{n.tags.map((t) => `#${t}`).join(" ")}</Muted>}
            <Muted>{formatDate(n.updatedAt)}</Muted>
            {open?.id === n.id && <View style={{ marginTop: 6 }}><Body>{open.body || "(empty)"}</Body></View>}
          </Pressable>
          <Row style={{ justifyContent: "flex-end", gap: 12 }}>
            <LinkButton title="Edit" onPress={() => edit(n.id)} />
            <LinkButton tone="bad" title="Delete" onPress={() => confirmDelete(n.title, () => run(() => api(`/knowledge/${n.id}`, { method: "DELETE" })))} />
          </Row>
        </Card>
      ))}
      <FormSheet visible={editing !== null} title={editing === "new" ? "New note" : "Edit note"} fields={NOTE_FIELDS}
        record={editing && editing !== "new" ? (editing as unknown as Record<string, unknown>) : null} onClose={() => setEditing(null)}
        onSubmit={async (body) => {
          if (editing === "new") await api("/knowledge", { method: "POST", body });
          else if (editing) await api(`/knowledge/${editing.id}`, { method: "PATCH", body });
          setOpen(null);
          await reload();
        }} />
    </Screen>
  );
}

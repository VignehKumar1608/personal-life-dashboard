import { Ionicons } from "@expo/vector-icons";
import { Stack } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { FormSheet, confirmDelete } from "@/components/form";
import { Body, Card, ErrorText, Loading, LinkButton, Muted, PageHead, Pill, Row, Screen, useTheme } from "@/components/ui";
import { useActions } from "@/lib/actions";
import { formatDate } from "@/lib/format";
import { TASK_FIELDS } from "@/lib/modules";
import { useApi, useSession } from "@/lib/session";

interface Task { id: string; title: string; notes: string | null; dueDate: string | null; priority: number; status: "OPEN" | "DONE"; category: string; remind: boolean; overdue: boolean }

export default function Tasks() {
  const t = useTheme();
  const { api } = useSession();
  const [show, setShow] = useState<"open" | "done">("open");
  const { data, error, loading, reload } = useApi<Task[]>(`/tasks?status=${show}`);
  const { error: actionError, run } = useActions(reload);
  const [editing, setEditing] = useState<Task | "new" | null>(null);

  const tab = (k: "open" | "done", label: string) => (
    <Pressable accessibilityRole="tab" accessibilityState={{ selected: show === k }} onPress={() => setShow(k)}
      style={{ flex: 1, alignItems: "center", paddingVertical: 10, borderRadius: 999, backgroundColor: show === k ? t.accent : "transparent" }}>
      <Body style={{ color: show === k ? t.onAccent : t.text, fontWeight: "700" }}>{label}</Body>
    </Pressable>
  );

  return (
    <Screen onRefresh={reload} refreshing={loading}>
      <Stack.Screen options={{ title: "Tasks" }} />
      <PageHead title="Tasks" subtitle="Things to do. Turn on a reminder to be notified." action={{ label: "Add", onPress: () => setEditing("new") }} />
      <View style={{ flexDirection: "row", backgroundColor: t.card, borderRadius: 999, padding: 4, borderWidth: 1, borderColor: t.line }}>{tab("open", "To do")}{tab("done", "Done")}</View>
      {(error || actionError) && <ErrorText>{actionError ?? error}</ErrorText>}
      {loading && !data ? <Loading /> : null}
      {data?.length === 0 && <Card><Muted>{show === "open" ? "Nothing to do. Nice." : "Nothing completed yet."}</Muted></Card>}
      {data?.map((x) => (
        <Card key={x.id}>
          <Row style={{ alignItems: "flex-start" }}>
            <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: x.status === "DONE" }} accessibilityLabel={`${x.status === "DONE" ? "Reopen" : "Complete"} ${x.title}`} hitSlop={8}
              onPress={() => run(() => api(`/tasks/${x.id}/${x.status === "DONE" ? "reopen" : "complete"}`, { method: "POST", body: {} }))}>
              <Ionicons name={x.status === "DONE" ? "checkmark-circle" : "ellipse-outline"} size={28} color={x.status === "DONE" ? t.accent : t.muted} />
            </Pressable>
            <View style={{ flex: 1, gap: 2 }}>
              <Body style={{ fontWeight: "600", textDecorationLine: x.status === "DONE" ? "line-through" : "none" }}>{x.title}</Body>
              <Muted>{x.dueDate ? formatDate(x.dueDate) : "No date"}{x.remind ? " · reminder on" : ""}{x.notes ? ` · ${x.notes}` : ""}</Muted>
              <Row style={{ justifyContent: "flex-start", gap: 6 }}>
                {x.priority === 1 ? <Pill tone="bad">High</Pill> : null}{x.overdue ? <Pill tone="bad">Overdue</Pill> : null}
              </Row>
            </View>
          </Row>
          <Row style={{ justifyContent: "flex-end", gap: 12 }}>
            <LinkButton title="Edit" onPress={() => setEditing(x)} />
            <LinkButton tone="bad" title="Delete" onPress={() => confirmDelete(x.title, () => run(() => api(`/tasks/${x.id}`, { method: "DELETE" })))} />
          </Row>
        </Card>
      ))}
      <FormSheet visible={editing !== null} title={editing === "new" ? "New task" : "Edit task"} fields={TASK_FIELDS} record={editing && editing !== "new" ? (editing as unknown as Record<string, unknown>) : null}
        onClose={() => setEditing(null)}
        onSubmit={async (body) => {
          if (editing === "new") await api("/tasks", { method: "POST", body });
          else if (editing) await api(`/tasks/${editing.id}`, { method: "PATCH", body });
          await reload();
        }} />
    </Screen>
  );
}

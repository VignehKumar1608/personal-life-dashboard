import { useState } from "react";
import { View } from "react-native";
import { FormSheet, confirmDelete } from "@/components/form";
import { Body, Button, Card, CardTitle, ErrorText, IconChip, LinkButton, Loading, Muted, PageHead, Pill, Row, Screen } from "@/components/ui";
import { useActions } from "@/lib/actions";
import { formatDate } from "@/lib/format";
import { REMINDER_CATEGORY, REMINDER_FIELDS, reminderBody } from "@/lib/modules";
import { useApi, useSession } from "@/lib/session";

interface Occurrence { id: string; dueDate: string; status: string; reminder: { title: string; priority: number; category: string } }
interface Reminder { id: string; title: string; category: string; priority: number; dueAt: string; rrule: string | null; offsetsDays: number[]; fireTime: string; sourceType: string | null }

export default function Reminders() {
  const { api } = useSession();
  const upcoming = useApi<Occurrence[]>("/reminders/upcoming?days=60");
  const mine = useApi<Reminder[]>("/reminders");
  const reload = async () => { await Promise.all([upcoming.reload(), mine.reload()]); };
  const { error: actionError, run } = useActions(reload);
  const [editing, setEditing] = useState<Reminder | "new" | null>(null);
  if (upcoming.loading && !upcoming.data) return <Loading />;
  if (!upcoming.data) return <Screen onRefresh={reload}><ErrorText>{upcoming.error ?? "Could not load"}</ErrorText></Screen>;
  const own = (mine.data ?? []).filter((r) => !r.sourceType);

  const act = (id: string, action: "complete" | "snooze" | "skip") =>
    run(() => api(`/occurrences/${id}/${action}`, { method: "POST", ...(action === "snooze" ? { body: { minutes: 24 * 60 } } : {}) }));

  return (
    <Screen onRefresh={reload} refreshing={upcoming.loading}>
      <PageHead title="Reminders" subtitle="Loan, card and insurance reminders come from those records." action={{ label: "Add", onPress: () => setEditing("new") }} />
      {actionError ? <ErrorText>{actionError}</ErrorText> : null}
      <Card>
        <CardTitle icon="alarm" tone="teal">Next 60 days</CardTitle>
        {upcoming.data.length === 0 && <Muted>Nothing due.</Muted>}
        {upcoming.data.map((o) => (
          <View key={o.id} style={{ gap: 6, paddingVertical: 6 }}>
            <Row style={{ alignItems: "flex-start" }}>
              <IconChip name="notifications" tone={o.reminder.priority === 1 ? "bad" : "cool"} size={32} />
              <View style={{ flex: 1 }}>
                <Body style={{ fontWeight: "600" }}>{o.reminder.title}</Body>
                <Muted>{formatDate(o.dueDate)} · {REMINDER_CATEGORY[o.reminder.category] ?? o.reminder.category}{o.status === "SNOOZED" ? " · snoozed" : ""}</Muted>
              </View>
              {o.reminder.priority === 1 ? <Pill tone="bad">High</Pill> : null}
            </Row>
            <Row style={{ justifyContent: "flex-start" }}>
              <View><Button title="Done" onPress={() => act(o.id, "complete")} /></View>
              <View><Button kind="plain" title="Tomorrow" onPress={() => act(o.id, "snooze")} /></View>
              <View><Button kind="plain" title="Skip" onPress={() => act(o.id, "skip")} /></View>
            </Row>
          </View>
        ))}
      </Card>
      <Card>
        <CardTitle icon="create" tone="gold">My reminders</CardTitle>
        {own.length === 0 && <Muted>None yet. Tap Add to create one.</Muted>}
        {own.map((r) => (
          <Row key={r.id} style={{ paddingVertical: 4, alignItems: "flex-start" }}>
            <View style={{ flex: 1 }}>
              <Body style={{ fontWeight: "600" }}>{r.title}</Body>
              <Muted>{formatDate(r.dueAt)}{r.rrule ? ` · ${r.rrule.replace("FREQ=", "").toLowerCase()}` : " · once"} · {r.fireTime}</Muted>
            </View>
            <LinkButton title="Edit" onPress={() => setEditing(r)} />
            <LinkButton tone="bad" title="Delete" onPress={() => confirmDelete(r.title, () => run(() => api(`/reminders/${r.id}`, { method: "DELETE" })))} />
          </Row>
        ))}
      </Card>
      <FormSheet visible={editing !== null} title={editing === "new" ? "New reminder" : "Edit reminder"} fields={REMINDER_FIELDS} record={editing && editing !== "new" ? (editing as unknown as Record<string, unknown>) : null}
        onClose={() => setEditing(null)}
        onSubmit={async (body) => {
          const b = reminderBody(body);
          if (editing === "new") await api("/reminders", { method: "POST", body: b });
          else if (editing) await api(`/reminders/${editing.id}`, { method: "PATCH", body: b });
          await reload();
        }} />
    </Screen>
  );
}

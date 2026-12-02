import { useState } from "react";
import { View } from "react-native";
import { Body, Button, Card, ErrorText, Loading, Muted, Row, Screen } from "@/components/ui";
import { formatDate } from "@/lib/format";
import { useApi, useSession } from "@/lib/session";

interface Occurrence { id: string; dueDate: string; status: string; reminder: { title: string; priority: number } }

export default function Reminders() {
  const { data, error, loading, reload } = useApi<Occurrence[]>("/reminders/upcoming?days=60");
  const { api } = useSession();
  const [actionError, setActionError] = useState<string | null>(null);
  if (loading && !data) return <Loading />;
  if (!data) return <Screen onRefresh={reload}><ErrorText>{error ?? "Could not load"}</ErrorText></Screen>;

  const act = async (id: string, action: "complete" | "snooze" | "skip") => {
    try {
      await api(`/occurrences/${id}/${action}`, { method: "POST", ...(action === "snooze" ? { body: { minutes: 24 * 60 } } : {}) });
      setActionError(null);
      await reload();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Could not update");
    }
  };

  return (
    <Screen onRefresh={reload} refreshing={loading}>
      {actionError && <ErrorText>{actionError}</ErrorText>}
      {data.length === 0 && <Muted>Nothing due in the next 60 days.</Muted>}
      {data.map((o) => (
        <Card key={o.id}>
          <Body style={{ fontWeight: "600" }}>{o.reminder.title}{o.reminder.priority === 1 ? "  · High" : ""}</Body>
          <Muted>{formatDate(o.dueDate)}{o.status === "SNOOZED" ? " · snoozed" : ""}</Muted>
          <Row style={{ justifyContent: "flex-start", marginTop: 6 }}>
            <View><Button title="Done" onPress={() => act(o.id, "complete")} /></View>
            <View><Button kind="plain" title="Tomorrow" onPress={() => act(o.id, "snooze")} /></View>
            <View><Button kind="plain" title="Skip" onPress={() => act(o.id, "skip")} /></View>
          </Row>
        </Card>
      ))}
    </Screen>
  );
}

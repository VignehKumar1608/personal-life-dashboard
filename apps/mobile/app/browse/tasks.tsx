import { Stack } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { Body, Button, Card, ErrorText, Input, Loading, Muted, Row, Screen } from "@/components/ui";
import { formatDate } from "@/lib/format";
import { parseOptionalDate } from "@/lib/more";
import { useApi, useSession } from "@/lib/session";

interface Task { id: string; title: string; dueDate: string | null; priority: number; overdue: boolean }

export default function Tasks() {
  const { data, error, loading, reload } = useApi<Task[]>("/tasks?status=open");
  const { api } = useSession();
  const [title, setTitle] = useState("");
  const [due, setDue] = useState("");
  const [remind, setRemind] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const add = async () => {
    const d = parseOptionalDate(due);
    if (!title.trim()) return setFormError("Give the task a title");
    if (!d.ok) return setFormError(d.error);
    try {
      await api("/tasks", { method: "POST", body: { title: title.trim(), dueDate: d.value ?? undefined, remind: remind && !!d.value } });
      setTitle(""); setDue(""); setRemind(false); setFormError(null);
      await reload();
    } catch (e) {
      setFormError(e instanceof Error ? e.message : "Could not save");
    }
  };
  const complete = async (id: string) => {
    try { await api(`/tasks/${id}/complete`, { method: "POST", body: {} }); await reload(); } catch (e) { setFormError(e instanceof Error ? e.message : "Could not update"); }
  };

  if (loading && !data) return <Loading />;
  return (
    <Screen onRefresh={reload} refreshing={loading}>
      <Stack.Screen options={{ title: "Tasks" }} />
      {(error || formError) && <ErrorText>{formError ?? error}</ErrorText>}
      <Card>
        <Input label="New task" value={title} onChangeText={setTitle} />
        <Input label="Due date (optional, YYYY-MM-DD)" value={due} onChangeText={setDue} autoCapitalize="none" keyboardType="numbers-and-punctuation" />
        <Row style={{ justifyContent: "flex-start" }}>
          <View><Button kind={remind ? "primary" : "plain"} title={remind ? "Reminder on" : "Remind me"} onPress={() => setRemind(!remind)} /></View>
          <View><Button title="Add" onPress={add} /></View>
        </Row>
      </Card>
      {data?.length === 0 && <Muted>No open tasks.</Muted>}
      {data?.map((t) => (
        <Card key={t.id}>
          <Body style={{ fontWeight: "600" }}>{t.title}{t.priority === 1 ? "  · High" : ""}</Body>
          <Muted>{t.dueDate ? `${formatDate(t.dueDate)}${t.overdue ? " · overdue" : ""}` : "No date"}</Muted>
          <View style={{ alignSelf: "flex-start" }}><Button title="Done" onPress={() => complete(t.id)} /></View>
        </Card>
      ))}
    </Screen>
  );
}

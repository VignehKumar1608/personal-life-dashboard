import { Stack } from "expo-router";
import { useState } from "react";
import { Banner, Body, Button, Card, ErrorText, Input, Muted, Screen } from "@/components/ui";
import { formatDate } from "@/lib/format";
import { useApi, useSession } from "@/lib/session";

interface Exchange { id: string; question: string; answer: string; caveats: string[]; createdAt: string }

export default function Assistant() {
  const status = useApi<{ aiEnabled: boolean }>("/assistant/status");
  const history = useApi<Exchange[]>("/assistant/history");
  const { api } = useSession();
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const ask = async () => {
    if (question.trim().length < 3) return setErr("Type a question first");
    setBusy(true);
    try {
      await api("/assistant/ask", { method: "POST", body: { question: question.trim() } });
      setQuestion(""); setErr(null);
      await history.reload();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not reach the assistant");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Screen onRefresh={history.reload} refreshing={history.loading}>
      <Stack.Screen options={{ title: "Assistant" }} />
      <Muted>It only reads your data and cannot change anything. Health records, documents and notes are kept out of it.</Muted>
      {status.data && !status.data.aiEnabled && <Banner>The assistant is off. Set LLM_BASE_URL and LLM_MODEL on the server.</Banner>}
      {err && <ErrorText>{err}</ErrorText>}
      <Card>
        <Input label="Your question" value={question} onChangeText={setQuestion} multiline editable={!busy} style={{ minHeight: 80, textAlignVertical: "top" }} />
        <Button title={busy ? "Looking it up…" : "Ask"} onPress={ask} disabled={busy || status.data?.aiEnabled === false} />
      </Card>
      {history.data?.map((x) => (
        <Card key={x.id}>
          <Body style={{ fontWeight: "600" }}>{x.question}</Body>
          <Body>{x.answer}</Body>
          {x.caveats.map((c) => <Muted key={c}>• {c}</Muted>)}
          <Muted>{formatDate(x.createdAt)}</Muted>
        </Card>
      ))}
    </Screen>
  );
}

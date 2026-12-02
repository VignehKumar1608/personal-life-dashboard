import { Stack } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { Banner, Body, Button, Card, ErrorText, H, Loading, Muted, Screen } from "@/components/ui";
import { formatDate } from "@/lib/format";
import { useApi, useSession } from "@/lib/session";

interface Appt { id: string; title: string; doctor: string | null; date: string; time: string | null; overdue: boolean }
interface Med { id: string; name: string; dosage: string | null; refillDate: string | null; refillSoon: boolean; active: boolean }
interface Trend { kind: string; unit: string; latest: { measuredOn: string; values: number[] } | null; change: number[] | null }

const LABEL: Record<string, string> = { weight: "Weight", blood_pressure: "Blood pressure", blood_sugar: "Blood sugar", heart_rate: "Heart rate", other: "Other" };

export default function Health() {
  const a = useApi<Appt[]>("/health/appointments?status=upcoming");
  const m = useApi<Med[]>("/health/medications");
  const tr = useApi<Trend[]>("/health/trends");
  const { api } = useSession();
  const [err, setErr] = useState<string | null>(null);
  if (!a.data || !m.data || !tr.data) return a.error ? <Screen onRefresh={a.reload}><ErrorText>{a.error}</ErrorText></Screen> : <Loading />;
  const refresh = async () => { await Promise.all([a.reload(), m.reload(), tr.reload()]); };
  const done = async (id: string) => {
    try { await api(`/health/appointments/${id}`, { method: "PATCH", body: { status: "DONE" } }); setErr(null); await refresh(); } catch (e) { setErr(e instanceof Error ? e.message : "Could not update"); }
  };
  const soon = m.data.filter((x) => x.refillSoon);
  return (
    <Screen onRefresh={refresh} refreshing={a.loading}>
      <Stack.Screen options={{ title: "Health" }} />
      {err && <ErrorText>{err}</ErrorText>}
      {soon.map((x) => <Banner key={x.id}>{x.name}: refill by {formatDate(x.refillDate)}.</Banner>)}
      <Card>
        <H>Appointments</H>
        {a.data.length === 0 && <Muted>None booked.</Muted>}
        {a.data.map((x) => (
          <View key={x.id} style={{ gap: 4, marginTop: 6 }}>
            <Body style={{ fontWeight: "600" }}>{x.title}</Body>
            <Muted>{formatDate(x.date)}{x.time ? ` at ${x.time}` : ""}{x.doctor ? ` · ${x.doctor}` : ""}{x.overdue ? " · date has passed" : ""}</Muted>
            <View style={{ alignSelf: "flex-start" }}><Button kind="plain" title="Mark done" onPress={() => done(x.id)} /></View>
          </View>
        ))}
      </Card>
      <Card>
        <H>Medicines</H>
        {m.data.filter((x) => x.active).length === 0 && <Muted>None added.</Muted>}
        {m.data.filter((x) => x.active).map((x) => (
          <View key={x.id} style={{ marginTop: 6 }}>
            <Body style={{ fontWeight: "600" }}>{x.name}</Body>
            <Muted>{[x.dosage, x.refillDate ? `refill by ${formatDate(x.refillDate)}` : null].filter(Boolean).join(" · ") || "—"}</Muted>
          </View>
        ))}
      </Card>
      <Card>
        <H>Latest readings</H>
        {tr.data.length === 0 && <Muted>No readings yet.</Muted>}
        {tr.data.map((x) => (
          <View key={x.kind} style={{ marginTop: 6 }}>
            <Body style={{ fontWeight: "600" }}>{LABEL[x.kind] ?? x.kind}: {x.latest?.values.join("/")} {x.unit}</Body>
            <Muted>{formatDate(x.latest?.measuredOn)}{x.change ? ` · ${x.change.map((c) => (c > 0 ? "+" : "") + c).join("/")} since the last` : ""}</Muted>
          </View>
        ))}
      </Card>
      <Muted>Health records stay on your server, encrypted, and are never sent to the AI. Add readings on the web.</Muted>
    </Screen>
  );
}

import { Stack } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { FormSheet, confirmDelete } from "@/components/form";
import { Banner, Body, Button, Card, CardTitle, ErrorText, LineChart, LinkButton, Loading, Muted, PageHead, Pill, Ring, Row, Screen, Stat } from "@/components/ui";
import { useActions } from "@/lib/actions";
import { todayYmd } from "@/lib/forms";
import { formatDate } from "@/lib/format";
import { APPT_FIELDS, MED_FIELDS, METRIC_FIELDS, METRIC_LABEL, WEIGHT_GOAL_FIELDS, WEIGHT_LOG_FIELDS } from "@/lib/modules";
import { readGoal, weightJourney } from "@/lib/weight";
import { useApi, useSession } from "@/lib/session";

interface Appt { id: string; title: string; doctor: string | null; date: string; time: string | null; notes: string | null; remind: boolean; overdue: boolean }
interface Med { id: string; name: string; dosage: string | null; notes: string | null; startDate: string | null; endDate: string | null; refillDate: string | null; refillSoon: boolean; active: boolean }
interface Metric { id: string; kind: string; unit: string; measuredOn: string; values: number[]; note: string | null }

type Sheet = { kind: "appt"; rec: Appt | null } | { kind: "med"; rec: Med | null } | { kind: "metric" } | { kind: "goal" } | { kind: "weight" } | null;

export default function Health() {
  const { api } = useSession();
  const a = useApi<Appt[]>("/health/appointments?status=upcoming");
  const m = useApi<Med[]>("/health/medications");
  const r = useApi<Metric[]>("/health/metrics");
  const me = useApi<{ settings: unknown }>("/auth/me");
  const refresh = async () => { await Promise.all([a.reload(), m.reload(), r.reload(), me.reload()]); };
  const { error: actionError, run } = useActions(refresh);
  const [sheet, setSheet] = useState<Sheet>(null);

  if (!a.data || !m.data || !r.data) return a.error ? <Screen onRefresh={refresh}><ErrorText>{a.error}</ErrorText></Screen> : <Loading />;
  const soon = m.data.filter((x) => x.refillSoon);
  const meds = m.data.filter((x) => x.active);

  const goal = readGoal(me.data?.settings);
  const weights = r.data.filter((x) => x.kind === "weight" && x.values[0] !== undefined).map((x) => ({ measuredOn: x.measuredOn, kg: x.values[0]! }));
  const journey = goal ? weightJourney(goal, weights, todayYmd()) : null;

  const submit = async (body: Record<string, unknown>) => {
    if (!sheet) return;
    if (sheet.kind === "goal") await api("/auth/settings", { method: "PATCH", body: { weightGoal: { startKg: body.startKg, targetKg: body.targetKg, startedOn: goal?.startedOn ?? todayYmd(), targetDate: body.targetDate ?? null } } });
    else if (sheet.kind === "weight") await api("/health/metrics", { method: "POST", body: { kind: "weight", values: [body.kg], measuredOn: body.measuredOn, note: body.note } });
    else if (sheet.kind === "appt") await api(sheet.rec ? `/health/appointments/${sheet.rec.id}` : "/health/appointments", { method: sheet.rec ? "PATCH" : "POST", body });
    else if (sheet.kind === "med") await api(sheet.rec ? `/health/medications/${sheet.rec.id}` : "/health/medications", { method: sheet.rec ? "PATCH" : "POST", body });
    else await api("/health/metrics", { method: "POST", body });
    await refresh();
  };
  const title = !sheet ? "" : sheet.kind === "goal" ? "Weight goal" : sheet.kind === "weight" ? "Log today's weight" : sheet.kind === "appt" ? (sheet.rec ? "Edit appointment" : "New appointment") : sheet.kind === "med" ? (sheet.rec ? "Edit medicine" : "New medicine") : "Add a reading";
  const fields = !sheet ? [] : sheet.kind === "goal" ? WEIGHT_GOAL_FIELDS : sheet.kind === "weight" ? WEIGHT_LOG_FIELDS : sheet.kind === "appt" ? APPT_FIELDS : sheet.kind === "med" ? MED_FIELDS : METRIC_FIELDS;
  const record = sheet?.kind === "goal" && goal ? (goal as unknown as Record<string, unknown>) : sheet && "rec" in sheet && sheet.rec ? (sheet.rec as unknown as Record<string, unknown>) : null;

  return (
    <Screen onRefresh={refresh} refreshing={a.loading}>
      <Stack.Screen options={{ title: "Health" }} />
      <PageHead title="Health" subtitle="Stays on your server, encrypted. Never sent to the AI." />
      {(actionError || a.error) && <ErrorText>{actionError ?? a.error}</ErrorText>}
      {soon.map((x) => <Banner key={x.id}>{x.name}: refill by {formatDate(x.refillDate)}.</Banner>)}

      <Card>
        <Row><CardTitle icon="trending-down" tone="teal">Weight journey</CardTitle>{goal ? <LinkButton title="Edit goal" onPress={() => setSheet({ kind: "goal" })} /> : null}</Row>
        {!journey ? (
          <>
            <Muted>Set your starting and goal weight, then log your weight to see progress, pace and the day you should reach it.</Muted>
            <Button title="Set my weight goal" onPress={() => setSheet({ kind: "goal" })} />
          </>
        ) : (
          <>
            <Row style={{ alignItems: "center", gap: 16, marginTop: 6 }}>
              <Ring pct={journey.pct} size={84} />
              <View style={{ flex: 1, gap: 2 }}>
                <Body style={{ fontWeight: "800", fontSize: 28 }}>{journey.currentKg} kg</Body>
                <Muted>{journey.reached ? `Goal of ${journey.targetKg} kg reached` : `${journey.remainingKg} kg to go to reach ${journey.targetKg} kg`}</Muted>
              </View>
            </Row>
            <Row style={{ gap: 10, marginTop: 10 }}>
              <View style={{ flex: 1 }}><Stat label="Lost so far" value={`${journey.lostKg} kg`} tone={journey.lostKg >= 0 ? "good" : "bad"} /></View>
              <View style={{ flex: 1 }}><Stat label="Per week" value={journey.perWeek === null ? "—" : `${journey.perWeek} kg`} /></View>
              <View style={{ flex: 1 }}><Stat label="Expected" value={journey.reached ? "Done" : journey.etaYmd ? formatDate(journey.etaYmd) : "—"} /></View>
            </Row>
            {goal?.targetDate ? (
              <View style={{ alignSelf: "flex-start", marginTop: 8 }}>
                <Pill tone={journey.onTrack ? "good" : "warn"}>{journey.onTrack ? `On track for ${formatDate(goal.targetDate)}` : `Behind the pace for ${formatDate(goal.targetDate)}`}</Pill>
              </View>
            ) : null}
            {journey.series.length >= 2 ? <View style={{ marginTop: 8 }}><LineChart points={journey.series} format={(v) => `${v} kg`} /></View> : <Muted>Log your weight a few times to see the chart.</Muted>}
            <Button title="Log today's weight" onPress={() => setSheet({ kind: "weight" })} />
          </>
        )}
      </Card>

      <Card>
        <Row><CardTitle icon="calendar" tone="cool">Appointments</CardTitle><LinkButton title="+ Add" onPress={() => setSheet({ kind: "appt", rec: null })} /></Row>
        {a.data.length === 0 && <Muted>None booked.</Muted>}
        {a.data.map((x) => (
          <View key={x.id} style={{ gap: 4, marginTop: 8 }}>
            <Body style={{ fontWeight: "600" }}>{x.title}</Body>
            <Muted>{formatDate(x.date)}{x.time ? ` at ${x.time}` : ""}{x.doctor ? ` · ${x.doctor}` : ""}</Muted>
            {x.overdue ? <View style={{ alignSelf: "flex-start" }}><Pill tone="bad">Date has passed</Pill></View> : null}
            <Row style={{ justifyContent: "flex-end", gap: 12 }}>
              <LinkButton title="Done" onPress={() => run(() => api(`/health/appointments/${x.id}`, { method: "PATCH", body: { status: "DONE" } }))} />
              <LinkButton title="Edit" onPress={() => setSheet({ kind: "appt", rec: x })} />
              <LinkButton tone="bad" title="Delete" onPress={() => confirmDelete(x.title, () => run(() => api(`/health/appointments/${x.id}`, { method: "DELETE" })))} />
            </Row>
          </View>
        ))}
      </Card>

      <Card>
        <Row><CardTitle icon="medkit" tone="hot">Medicines</CardTitle><LinkButton title="+ Add" onPress={() => setSheet({ kind: "med", rec: null })} /></Row>
        {meds.length === 0 && <Muted>None added.</Muted>}
        {meds.map((x) => (
          <View key={x.id} style={{ marginTop: 8, gap: 2 }}>
            <Body style={{ fontWeight: "600" }}>{x.name}</Body>
            <Muted>{[x.dosage, x.refillDate ? `refill by ${formatDate(x.refillDate)}` : null].filter(Boolean).join(" · ") || "—"}</Muted>
            <Row style={{ justifyContent: "flex-end", gap: 12 }}>
              <LinkButton title="Edit" onPress={() => setSheet({ kind: "med", rec: x })} />
              <LinkButton tone="bad" title="Delete" onPress={() => confirmDelete(x.name, () => run(() => api(`/health/medications/${x.id}`, { method: "DELETE" })))} />
            </Row>
          </View>
        ))}
      </Card>

      <Card>
        <Row><CardTitle icon="pulse" tone="teal">Readings</CardTitle><LinkButton title="+ Add" onPress={() => setSheet({ kind: "metric" })} /></Row>
        {r.data.length === 0 && <Muted>No readings yet.</Muted>}
        {r.data.slice(0, 15).map((x) => (
          <Row key={x.id} style={{ marginTop: 8, alignItems: "flex-start" }}>
            <View style={{ flex: 1 }}>
              <Body style={{ fontWeight: "600" }}>{METRIC_LABEL[x.kind] ?? x.kind}: {x.values.join("/")} {x.unit}</Body>
              <Muted>{formatDate(x.measuredOn)}{x.note ? ` · ${x.note}` : ""}</Muted>
            </View>
            <LinkButton tone="bad" title="Delete" onPress={() => confirmDelete("this reading", () => run(() => api(`/health/metrics/${x.id}`, { method: "DELETE" })))} />
          </Row>
        ))}
        {r.data.length > 15 && <Muted>Showing the latest 15 of {r.data.length}.</Muted>}
      </Card>

      <FormSheet visible={sheet !== null} title={title} fields={fields} record={record} onClose={() => setSheet(null)} onSubmit={submit}
        note={sheet?.kind === "metric" || sheet?.kind === "weight" ? `Today is ${formatDate(todayYmd())}.` : sheet?.kind === "goal" ? "Your progress and pace are worked out from your logged weights." : undefined} />
    </Screen>
  );
}

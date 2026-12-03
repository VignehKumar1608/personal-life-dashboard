import { Stack } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { FormSheet, confirmDelete } from "@/components/form";
import { Body, Card, ErrorText, IconChip, KV, LinkButton, Loading, Muted, PageHead, Pill, Ring, Row, Screen, useTheme } from "@/components/ui";
import { useActions } from "@/lib/actions";
import { formatDate, formatMonth, rupees, rupeesShort } from "@/lib/format";
import { CONTRIBUTION_FIELDS, GOAL_FIELDS, INVESTMENT_FIELDS, SAVINGS_LABEL, VALUE_FIELDS, contributionBody } from "@/lib/modules";
import { useApi, useSession } from "@/lib/session";

interface Goal { id: string; name: string; kind: string; targetAmount: number; targetDate: string | null; monthlyContribution: number; current: number; progressPct: number; monthsLeft: number | null; requiredMonthly: number; shortfallMonthly: number; expectedAchievementMonth: string | null; status: "complete" | "on_track" | "behind" | "no_date" | "archived"; planVsActual: { behindBy: number } }
interface Investment { id: string; name: string; kind: string; institution: string | null; investedAmount: number; currentValue: number; valueAsOf: string; maturityDate: string | null; gain: number; gainPct: number | null; stale: boolean; valueAgeDays: number }
const STATUS: Record<Goal["status"], [string, "good" | "bad" | undefined]> = { complete: ["Reached", "good"], on_track: ["On track", "good"], behind: ["Behind", "bad"], no_date: ["No target date", undefined], archived: ["Archived", undefined] };

export default function Savings() {
  const t = useTheme();
  const { api } = useSession();
  const [tab, setTab] = useState<"goals" | "holdings">("goals");
  const goals = useApi<Goal[]>("/savings/goals");
  const inv = useApi<Investment[]>("/savings/investments");
  const reload = async () => { await Promise.all([goals.reload(), inv.reload()]); };
  const { error: actionError, run } = useActions(reload);
  const [goalForm, setGoalForm] = useState<Goal | "new" | null>(null);
  const [invForm, setInvForm] = useState<Investment | "new" | null>(null);
  const [contrib, setContrib] = useState<Goal | null>(null);
  const [valueFor, setValueFor] = useState<Investment | null>(null);

  const tabBtn = (k: "goals" | "holdings", label: string) => (
    <Pressable accessibilityRole="tab" accessibilityState={{ selected: tab === k }} onPress={() => setTab(k)}
      style={{ flex: 1, alignItems: "center", paddingVertical: 10, borderRadius: 999, backgroundColor: tab === k ? t.accent : "transparent" }}>
      <Body style={{ color: tab === k ? t.onAccent : t.text, fontWeight: "700" }}>{label}</Body>
    </Pressable>
  );
  const err = goals.error ?? inv.error ?? actionError;
  const loading = (goals.loading && !goals.data) || (inv.loading && !inv.data);

  return (
    <Screen onRefresh={reload} refreshing={goals.loading || inv.loading}>
      <Stack.Screen options={{ title: "Savings" }} />
      <PageHead title="Savings" subtitle="Goals and holdings. Values are entered by you." action={{ label: "Add", onPress: () => (tab === "goals" ? setGoalForm("new") : setInvForm("new")) }} />
      <View style={{ flexDirection: "row", backgroundColor: t.card, borderRadius: 999, padding: 4, borderWidth: 1, borderColor: t.line }}>{tabBtn("goals", "Goals")}{tabBtn("holdings", "Holdings")}</View>
      {err ? <ErrorText>{err}</ErrorText> : null}
      {loading ? <Loading /> : null}

      {tab === "goals" && goals.data?.length === 0 && <Card><Muted>No goals yet. Tap Add.</Muted></Card>}
      {tab === "goals" && goals.data?.map((g) => {
        const [label, tone] = STATUS[g.status];
        return (
          <Card key={g.id}>
            <Row>
              <Ring pct={g.progressPct} size={52} />
              <View style={{ flex: 1 }}><Body style={{ fontWeight: "700" }}>{g.name}</Body><Muted>{SAVINGS_LABEL[g.kind] ?? g.kind}</Muted></View>
              <Pill tone={tone}>{label}</Pill>
            </Row>
            <Body><Body style={{ fontWeight: "700" }}>{rupees(g.current)}</Body> of {rupees(g.targetAmount)}</Body>
            <Muted>{g.targetDate ? `By ${formatDate(g.targetDate)}` : "No target date"}</Muted>
            {g.status !== "complete" && g.monthsLeft !== null ? <Muted>You need {rupees(g.requiredMonthly)} a month ({g.monthsLeft} months left). You plan {rupees(g.monthlyContribution)}{g.shortfallMonthly > 0 ? `, ${rupees(g.shortfallMonthly)} short` : ""}.</Muted> : null}
            {g.status !== "complete" ? <Muted>{g.expectedAchievementMonth ? `At the current plan you reach it in ${formatMonth(g.expectedAchievementMonth)}.` : "At the current plan it is not reached. Add a monthly amount."}</Muted> : null}
            <Row style={{ justifyContent: "flex-start", gap: 12, flexWrap: "wrap" }}>
              <LinkButton title="Add savings" onPress={() => setContrib(g)} />
              <LinkButton title="Edit" onPress={() => setGoalForm(g)} />
              <LinkButton title="Archive" onPress={() => run(() => api(`/savings/goals/${g.id}`, { method: "PATCH", body: { archived: true } }))} />
            </Row>
          </Card>
        );
      })}

      {tab === "holdings" && inv.data?.length === 0 && <Card><Muted>Nothing added yet. Tap Add.</Muted></Card>}
      {tab === "holdings" && inv.data?.map((i) => (
        <Card key={i.id}>
          <Row>
            <IconChip name="trending-up" tone="teal" />
            <View style={{ flex: 1 }}><Body style={{ fontWeight: "700" }}>{i.name}</Body><Muted>{SAVINGS_LABEL[i.kind] ?? i.kind}{i.institution ? ` · ${i.institution}` : ""}</Muted></View>
            <Body style={{ fontWeight: "700" }}>{rupeesShort(i.currentValue)}</Body>
          </Row>
          <KV label="Put in" value={rupees(i.investedAmount)} />
          <KV label={i.gain >= 0 ? "Gain" : "Loss"} value={`${rupees(Math.abs(i.gain))}${i.gainPct !== null ? ` (${i.gainPct}%)` : ""}`} />
          <KV label="Value as of" value={formatDate(i.valueAsOf)} />
          {i.maturityDate ? <KV label="Matures" value={formatDate(i.maturityDate)} /> : null}
          {i.stale ? <Pill tone="warn">Value is {i.valueAgeDays} days old</Pill> : null}
          <Row style={{ justifyContent: "flex-start", gap: 12, flexWrap: "wrap" }}>
            <LinkButton title="Update value" onPress={() => setValueFor(i)} />
            <LinkButton title="Edit" onPress={() => setInvForm(i)} />
            <LinkButton tone="bad" title="Close" onPress={() => confirmDelete(i.name, () => run(() => api(`/savings/investments/${i.id}`, { method: "PATCH", body: { closed: true } })), "It leaves your holdings and its maturity reminder stops.")} />
          </Row>
        </Card>
      ))}

      <FormSheet visible={goalForm !== null} title={goalForm === "new" ? "New goal" : "Edit goal"} fields={GOAL_FIELDS} record={goalForm && goalForm !== "new" ? (goalForm as unknown as Record<string, unknown>) : null}
        onClose={() => setGoalForm(null)}
        onSubmit={async (body) => { if (goalForm === "new") await api("/savings/goals", { method: "POST", body }); else if (goalForm) await api(`/savings/goals/${goalForm.id}`, { method: "PATCH", body }); await reload(); }} />
      <FormSheet visible={invForm !== null} title={invForm === "new" ? "Add a holding" : "Edit holding"} fields={INVESTMENT_FIELDS} record={invForm && invForm !== "new" ? (invForm as unknown as Record<string, unknown>) : null}
        onClose={() => setInvForm(null)}
        onSubmit={async (body) => { if (invForm === "new") await api("/savings/investments", { method: "POST", body }); else if (invForm) await api(`/savings/investments/${invForm.id}`, { method: "PATCH", body }); await reload(); }} />
      <FormSheet visible={contrib !== null} title={contrib ? `Add to ${contrib.name}` : ""} fields={CONTRIBUTION_FIELDS} record={null} submitLabel="Record" onClose={() => setContrib(null)}
        onSubmit={async (body) => { if (contrib) await api(`/savings/goals/${contrib.id}/contributions`, { method: "POST", body: contributionBody(body) }); await reload(); }} />
      <FormSheet visible={valueFor !== null} title={valueFor ? `New value of ${valueFor.name}` : ""} fields={VALUE_FIELDS} record={null} onClose={() => setValueFor(null)}
        onSubmit={async (body) => { if (valueFor) await api(`/savings/investments/${valueFor.id}/value`, { method: "POST", body }); await reload(); }} />
    </Screen>
  );
}

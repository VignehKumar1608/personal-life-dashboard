import { Stack } from "expo-router";
import { View } from "react-native";
import { Banner, Body, Card, ErrorText, H, Loading, Muted, Row, Screen, Stat, useTheme } from "@/components/ui";
import { formatDate, rupees, rupeesShort } from "@/lib/format";
import { kindLabel, progressWidth } from "@/lib/more";
import { useApi } from "@/lib/session";

interface Summary { totalInvested: number; totalValue: number; gain: number; gainPct: number | null; staleCount: number; plannedMonthlyContributions: number; goals: { id: string; name: string; progressPct: number; current: number; target: number; status: string }[] }
interface Investment { id: string; name: string; kind: string; currentValue: number; valueAsOf: string; gain: number; stale: boolean; maturityDate: string | null }

export default function Savings() {
  const s = useApi<Summary>("/savings/summary");
  const inv = useApi<Investment[]>("/savings/investments");
  const t = useTheme();
  if (!s.data || !inv.data) return s.error ? <Screen onRefresh={s.reload}><ErrorText>{s.error}</ErrorText></Screen> : <Loading />;
  const d = s.data;
  const refresh = async () => { await Promise.all([s.reload(), inv.reload()]); };
  return (
    <Screen onRefresh={refresh} refreshing={s.loading}>
      <Stack.Screen options={{ title: "Savings" }} />
      <Row style={{ flexWrap: "wrap" }}>
        <Stat label="Total held" value={rupeesShort(d.totalValue)} />
        <Stat label="Gain or loss" value={rupeesShort(d.gain)} tone={d.gain < 0 ? "bad" : "good"} />
      </Row>
      {d.staleCount > 0 && <Banner>{d.staleCount} value{d.staleCount === 1 ? " is" : "s are"} more than a month old, so the total may be off.</Banner>}
      <Card>
        <H>Goals</H>
        {d.goals.length === 0 && <Muted>No goals yet. Add them on the web.</Muted>}
        {d.goals.map((g) => (
          <View key={g.id} style={{ gap: 4, marginTop: 6 }}>
            <Row><Body>{g.name}</Body><Muted>{g.progressPct}%</Muted></Row>
            <View style={{ height: 8, borderRadius: 4, backgroundColor: t.line, overflow: "hidden" }}>
              <View style={{ width: progressWidth(g.progressPct), height: 8, backgroundColor: g.status === "behind" ? t.warn : t.accent }} />
            </View>
            <Muted>{rupees(g.current)} of {rupees(g.target)}</Muted>
          </View>
        ))}
      </Card>
      <Card>
        <H>Holdings</H>
        {inv.data.length === 0 && <Muted>Nothing added yet.</Muted>}
        {inv.data.map((i) => (
          <View key={i.id} style={{ marginTop: 6 }}>
            <Row><Body style={{ fontWeight: "600" }}>{i.name}</Body><Body>{rupees(i.currentValue)}</Body></Row>
            <Muted>{kindLabel(i.kind)} · as of {formatDate(i.valueAsOf)}{i.stale ? " · out of date" : ""}{i.maturityDate ? ` · matures ${formatDate(i.maturityDate)}` : ""}</Muted>
          </View>
        ))}
      </Card>
      <Muted>Add or change goals and holdings on the web. Values are entered by you; the app does not look up prices.</Muted>
    </Screen>
  );
}

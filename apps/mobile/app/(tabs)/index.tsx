import { LinearGradient } from "expo-linear-gradient";
import { useState } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Banner, BarsMini, Body, Button, Card, CardTitle, Donut, ErrorText, Greeting, Hero, IconChip, LineChart, Loading, Muted, RankRow, Row, Screen, Segmented, T, useTheme } from "@/components/ui";
import { CATEGORY_LABELS, formatDate, formatMonth, rupees, rupeesShort } from "@/lib/format";
import { useApi, useSession } from "@/lib/session";

interface Summary {
  asOf: string;
  finance: { byCategory: Record<string, number>; totalDebt: number; monthlyDebtPayments: number; monthlyIncome: number; estimatedMonthlySurplus: number; debtFreeMonth: string | null };
  projection: { months: { month: string; surplus: number }[]; firstDeficitMonth: string | null; firstNegativeCashMonth: string | null; lowestCash: { month: string; cash: number } | null };
  upcoming: { occurrenceId: string; title: string; dueDate: string; priority: number }[];
  pendingPayments: { id: string; debtName: string; amount: number; dueDate: string | null; status: string }[];
  renewals: { id: string; name: string; renewalDate: string; premiumAmount: number | null }[];
  construction: null | { name: string; totals: { paid: number; budget: number }; currentStage: { name: string; completionPct: number } | null; projectedCompletion: string | null; delayDays: number | null; alerts: { severity: string; message: string }[] };
}

export default function Overview() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { data: s, error, loading, reload } = useApi<Summary>("/dashboard/summary");
  const me = useApi<{ displayName: string | null; email: string }>("/auth/me");
  const [range, setRange] = useState("12");
  const { api } = useSession();
  if (loading && !s) return <Loading />;
  if (!s) return <Screen onRefresh={reload}><ErrorText>{error ?? "Could not load"}</ErrorText></Screen>;
  const p = s.projection;
  const left = s.finance.estimatedMonthlySurplus;
  const slices = Object.entries(s.finance.byCategory).filter(([, v]) => v > 0).sort((x, y) => y[1] - x[1]).map(([k, v]) => ({ label: CATEGORY_LABELS[k] ?? k, value: v }));
  const totalOwed = slices.reduce((a, x) => a + x.value, 0);
  const months = p.months.slice(0, Number(range));
  const line = months.map((m) => ({ label: formatMonth(m.month).slice(0, 3), value: m.surplus }));
  const bars = p.months.slice(0, 6).map((m) => ({ label: formatMonth(m.month).slice(0, 3), value: m.surplus }));
  const rankColour = [t.coral, "#ffffff", t.mustard];
  const name = me.data?.displayName || me.data?.email.split("@")[0] || "there";
  const done = async (id: string) => {
    await api(`/occurrences/${id}/complete`, { method: "POST" });
    await reload();
  };
  return (
    <Screen onRefresh={reload} refreshing={loading}>
      {/* Coral header card with the greeting and the number that matters most. */}
      <LinearGradient colors={["#f6688d", "#e8446f"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: 34, padding: 20, gap: 14, overflow: "hidden", marginHorizontal: -4, marginTop: Math.max(0, insets.top - 8) }}>
        <Greeting name={name} date={formatDate(s.asOf)} onDark />
        <View>
          <T style={{ color: "#fff", opacity: 0.85, fontSize: 14, fontWeight: "700" }}>You owe in total</T>
          <T style={{ color: "#fff", fontSize: 50, fontWeight: "800", letterSpacing: -1.5 }} adjustsFontSizeToFit numberOfLines={1}>{rupees(s.finance.totalDebt)}</T>
          <T style={{ color: "#fff", opacity: 0.9, fontSize: 13, fontWeight: "700" }}>{s.finance.debtFreeMonth ? `Debt-free around ${formatMonth(s.finance.debtFreeMonth)}` : "Add rates and payments for a debt-free date"}</T>
        </View>
        <View pointerEvents="none" style={{ position: "absolute", right: -40, top: -40, width: 150, height: 150, borderRadius: 75, backgroundColor: "rgba(255,255,255,0.14)" }} />
        <View pointerEvents="none" style={{ position: "absolute", right: 40, bottom: -60, width: 120, height: 120, borderRadius: 60, backgroundColor: "rgba(255,255,255,0.1)" }} />
      </LinearGradient>

      {p.firstNegativeCashMonth ? <Banner tone="bad">Cash runs out in {formatMonth(p.firstNegativeCashMonth)} on the current plan.</Banner>
        : p.firstDeficitMonth ? <Banner>Spending exceeds income from {formatMonth(p.firstDeficitMonth)}. Savings cover it for now.</Banner> : null}

      {/* Three round stat pills, like Total / Completed / Upcoming. */}
      <Row style={{ alignItems: "stretch", gap: 10 }}>
        {[
          { icon: "wallet" as const, value: rupeesShort(s.finance.monthlyDebtPayments), label: "Debt / month", bg: t.soft },
          { icon: "trending-up" as const, value: rupeesShort(s.finance.monthlyIncome), label: "Income / month", bg: t.soft },
          { icon: (left < 0 ? "trending-down" : "cash") as "cash", value: rupeesShort(left), label: "Left / month", bg: left < 0 ? t.badSoft : t.soft },
        ].map((x) => (
          <View key={x.label} style={{ flex: 1, backgroundColor: x.bg, borderRadius: 30, paddingVertical: 14, alignItems: "center", gap: 4 }}>
            <IconChip name={x.icon} tone={x.label === "Income / month" ? "teal" : x.label === "Left / month" ? (left < 0 ? "bad" : "gold") : "hot"} size={34} />
            <T style={{ color: left < 0 && x.label === "Left / month" ? t.bad : t.text, fontSize: 19, fontWeight: "800" }} adjustsFontSizeToFit numberOfLines={1}>{x.value}</T>
            <T style={{ color: t.muted, fontSize: 11, fontWeight: "700" }}>{x.label}</T>
          </View>
        ))}
      </Row>

      <Card>
        <Row>
          <CardTitle icon="pulse" tone="hot">Left each month</CardTitle>
          <Segmented options={[["6", "6 mo"], ["12", "12 mo"]]} value={range} onChange={setRange} />
        </Row>
        <Muted>Tap the line to see a month. Money left after costs, savings and debt.</Muted>
        <LineChart points={line} format={rupeesShort} />
      </Card>

      {/* Teal leaderboard card: biggest debts first. */}
      <View style={{ backgroundColor: t.teal, borderRadius: 34, padding: 18, gap: 10, overflow: "hidden" }}>
        <T style={{ color: "#fff", fontSize: 24, fontWeight: "800" }}>Where the debt is</T>
        <T style={{ color: "#fff", opacity: 0.85, fontSize: 13, fontWeight: "600" }}>Share of what you owe, by type</T>
        {slices.length === 0 ? <T style={{ color: "#fff" }}>No debts yet.</T> : slices.slice(0, 4).map((x, i) => (
          <RankRow key={x.label} rank={i + 1} label={x.label} value={rupees(x.value)} pct={totalOwed ? (x.value / totalOwed) * 100 : 0} color={rankColour[i] ?? "#ffffff"} />
        ))}
        <View pointerEvents="none" style={{ position: "absolute", right: -50, top: -50, width: 160, height: 160, borderRadius: 80, backgroundColor: "rgba(255,255,255,0.08)" }} />
      </View>

      <Card>
        <CardTitle icon="pie-chart" tone="cool">Debt by type</CardTitle>
        {slices.length === 0 ? <Muted>No debts yet.</Muted> : <Donut slices={slices} centre={rupeesShort(s.finance.totalDebt)} caption="Total debt" />}
      </Card>

      <Card>
        <CardTitle icon="stats-chart" tone="gold">Next six months</CardTitle>
        <BarsMini items={bars} format={rupeesShort} />
      </Card>

      <Card>
        <CardTitle icon="alarm" tone="teal">Coming up</CardTitle>
        {s.pendingPayments.length === 0 && s.upcoming.length === 0 && <Muted>Nothing in the next 30 days.</Muted>}
        {s.pendingPayments.map((x) => (
          <Row key={x.id} style={{ paddingVertical: 4 }}>
            <IconChip name={x.status === "OVERDUE" ? "alert-circle" : "card"} tone={x.status === "OVERDUE" ? "bad" : "gold"} />
            <View style={{ flex: 1 }}><Body style={{ fontWeight: "700" }}>{x.debtName}</Body><Muted>{x.status === "OVERDUE" ? "Overdue" : "Pending"} · {formatDate(x.dueDate)}</Muted></View>
            <Body style={{ fontWeight: "800" }}>{rupees(x.amount)}</Body>
          </Row>
        ))}
        {s.upcoming.slice(0, 6).map((u) => (
          <Row key={u.occurrenceId} style={{ paddingVertical: 4 }}>
            <IconChip name="calendar" tone="cool" />
            <View style={{ flex: 1 }}><Body style={{ fontWeight: "700" }}>{u.title}</Body><Muted>{formatDate(u.dueDate)}</Muted></View>
            <Button kind="plain" title="Done" onPress={() => done(u.occurrenceId)} />
          </Row>
        ))}
      </Card>

      {s.renewals.length > 0 && (
        <Card>
          <CardTitle icon="shield-checkmark" tone="cool">Renewals (90 days)</CardTitle>
          {s.renewals.map((r) => <Row key={r.id}><IconChip name="shield-checkmark" tone="cool" /><View style={{ flex: 1 }}><Body style={{ fontWeight: "700" }}>{r.name}</Body><Muted>{formatDate(r.renewalDate)}</Muted></View><Body style={{ fontWeight: "800" }}>{rupees(r.premiumAmount)}</Body></Row>)}
        </Card>
      )}

      {s.construction && (
        <Hero tone="gold" icon="construct" label={`Home construction · ${s.construction.name}`} value={rupeesShort(s.construction.totals.paid)}
          sub={`paid of ${rupeesShort(s.construction.totals.budget)}${s.construction.currentStage ? ` · ${s.construction.currentStage.name} ${s.construction.currentStage.completionPct}%` : ""}${s.construction.delayDays && s.construction.delayDays > 0 ? ` · ${s.construction.delayDays} days late` : ""}`} />
      )}
      {s.construction?.alerts.slice(0, 2).map((a, i) => <Banner key={i} tone={a.severity === "high" ? "bad" : "warn"}>{a.message}</Banner>)}
    </Screen>
  );
}

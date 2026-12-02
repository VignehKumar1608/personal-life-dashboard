import { View } from "react-native";
import { Banner, BarsMini, Body, Button, Card, CardTitle, Donut, ErrorText, Hero, IconChip, Loading, Muted, Row, Screen } from "@/components/ui";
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
  const { data: s, error, loading, reload } = useApi<Summary>("/dashboard/summary");
  const { api } = useSession();
  if (loading && !s) return <Loading />;
  if (!s) return <Screen onRefresh={reload}><ErrorText>{error ?? "Could not load"}</ErrorText></Screen>;
  const p = s.projection;
  const left = s.finance.estimatedMonthlySurplus;
  const slices = Object.entries(s.finance.byCategory).filter(([, v]) => v > 0).sort((x, y) => y[1] - x[1]).map(([k, v]) => ({ label: CATEGORY_LABELS[k] ?? k, value: v }));
  const bars = p.months.slice(0, 12).map((m) => ({ label: formatMonth(m.month).slice(0, 3), value: m.surplus }));
  const done = async (id: string) => {
    await api(`/occurrences/${id}/complete`, { method: "POST" });
    await reload();
  };
  return (
    <Screen onRefresh={reload} refreshing={loading}>
      <Muted>As of {formatDate(s.asOf)}</Muted>
      {p.firstNegativeCashMonth ? <Banner tone="bad">Cash runs out in {formatMonth(p.firstNegativeCashMonth)} on the current plan.</Banner>
        : p.firstDeficitMonth ? <Banner>Spending exceeds income from {formatMonth(p.firstDeficitMonth)}. Savings cover it for now.</Banner> : null}
      <Row style={{ flexWrap: "wrap", alignItems: "stretch" }}>
        <Hero tone="hot" icon="card" label="Total debt" value={rupeesShort(s.finance.totalDebt)} sub={s.finance.debtFreeMonth ? `Debt-free ${formatMonth(s.finance.debtFreeMonth)}` : "No debt-free date yet"} />
        <Hero tone="cool" icon="wallet" label="Debt payments / month" value={rupeesShort(s.finance.monthlyDebtPayments)} sub="Your share only" />
        <Hero tone="teal" icon="trending-up" label="Income / month" value={rupeesShort(s.finance.monthlyIncome)} />
        <Hero tone={left < 0 ? "bad" : "gold"} icon={left < 0 ? "trending-down" : "cash"} label="Left each month" value={rupeesShort(left)} sub="After costs, savings and debt" />
      </Row>

      <Card>
        <CardTitle icon="pie-chart" tone="hot">Debt by type</CardTitle>
        {slices.length === 0 ? <Muted>No debts yet.</Muted> : <Donut slices={slices} centre={rupeesShort(s.finance.totalDebt)} caption="Total debt" />}
      </Card>

      <Card>
        <CardTitle icon="stats-chart" tone="gold">Monthly surplus</CardTitle>
        <Muted>Next 12 months</Muted>
        <BarsMini items={bars} />
      </Card>

      <Card>
        <CardTitle icon="alarm" tone="teal">Coming up</CardTitle>
        {s.pendingPayments.length === 0 && s.upcoming.length === 0 && <Muted>Nothing in the next 30 days.</Muted>}
        {s.pendingPayments.map((x) => (
          <Row key={x.id} style={{ paddingVertical: 4 }}>
            <IconChip name={x.status === "OVERDUE" ? "alert-circle" : "card"} tone={x.status === "OVERDUE" ? "bad" : "gold"} />
            <View style={{ flex: 1 }}><Body>{x.debtName}</Body><Muted>{x.status === "OVERDUE" ? "Overdue" : "Pending"} · {formatDate(x.dueDate)}</Muted></View>
            <Body style={{ fontWeight: "600" }}>{rupees(x.amount)}</Body>
          </Row>
        ))}
        {s.upcoming.slice(0, 6).map((u) => (
          <Row key={u.occurrenceId} style={{ paddingVertical: 4 }}>
            <IconChip name="calendar" tone="cool" />
            <View style={{ flex: 1 }}><Body>{u.title}</Body><Muted>{formatDate(u.dueDate)}</Muted></View>
            <Button kind="plain" title="Done" onPress={() => done(u.occurrenceId)} />
          </Row>
        ))}
      </Card>

      {s.renewals.length > 0 && (
        <Card>
          <CardTitle icon="shield-checkmark" tone="cool">Renewals (90 days)</CardTitle>
          {s.renewals.map((r) => <Row key={r.id}><IconChip name="shield-checkmark" tone="cool" /><View style={{ flex: 1 }}><Body>{r.name}</Body><Muted>{formatDate(r.renewalDate)}</Muted></View><Body style={{ fontWeight: "600" }}>{rupees(r.premiumAmount)}</Body></Row>)}
        </Card>
      )}

      {s.construction && (
        <Card>
          <CardTitle icon="construct" tone="gold">Home construction</CardTitle>
          <Muted>{s.construction.name} · paid {rupeesShort(s.construction.totals.paid)} of {rupeesShort(s.construction.totals.budget)}</Muted>
          {s.construction.currentStage && <Body>{s.construction.currentStage.name}: {s.construction.currentStage.completionPct}%</Body>}
          {s.construction.projectedCompletion && <Muted>Finish {formatDate(s.construction.projectedCompletion)}{s.construction.delayDays && s.construction.delayDays > 0 ? ` (${s.construction.delayDays} days late)` : ""}</Muted>}
          {s.construction.alerts.slice(0, 2).map((a, i) => <Banner key={i} tone={a.severity === "high" ? "bad" : "warn"}>{a.message}</Banner>)}
        </Card>
      )}
    </Screen>
  );
}

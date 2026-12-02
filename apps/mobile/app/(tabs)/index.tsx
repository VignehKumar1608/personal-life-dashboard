import { View } from "react-native";
import { Banner, Body, Button, Card, ErrorText, H, Loading, Muted, Row, Screen, Stat } from "@/components/ui";
import { formatDate, formatMonth, rupees, rupeesShort } from "@/lib/format";
import { useApi, useSession } from "@/lib/session";

interface Summary {
  asOf: string;
  finance: { totalDebt: number; monthlyDebtPayments: number; monthlyIncome: number; estimatedMonthlySurplus: number; debtFreeMonth: string | null };
  projection: { firstDeficitMonth: string | null; firstNegativeCashMonth: string | null; lowestCash: { month: string; cash: number } | null };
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
        <Stat label="Total debt" value={rupeesShort(s.finance.totalDebt)} />
        <Stat label="Debt payments / month" value={rupeesShort(s.finance.monthlyDebtPayments)} />
        <Stat label="Income / month" value={rupeesShort(s.finance.monthlyIncome)} />
        <Stat label="Left each month" value={rupeesShort(s.finance.estimatedMonthlySurplus)} tone={s.finance.estimatedMonthlySurplus < 0 ? "bad" : "good"} />
      </Row>

      <Card>
        <H>Coming up</H>
        {s.upcoming.length === 0 && <Muted>Nothing in the next 30 days.</Muted>}
        {s.upcoming.slice(0, 6).map((u) => (
          <Row key={u.occurrenceId} style={{ paddingVertical: 4 }}>
            <View style={{ flex: 1 }}><Body>{u.title}</Body><Muted>{formatDate(u.dueDate)}</Muted></View>
            <Button kind="plain" title="Done" onPress={() => done(u.occurrenceId)} />
          </Row>
        ))}
      </Card>

      {s.renewals.length > 0 && (
        <Card>
          <H>Renewals (90 days)</H>
          {s.renewals.map((r) => <Row key={r.id}><Body>{r.name}</Body><Muted>{formatDate(r.renewalDate)} · {rupees(r.premiumAmount)}</Muted></Row>)}
        </Card>
      )}

      {s.construction && (
        <Card>
          <H>Home construction</H>
          <Muted>{s.construction.name} · paid {rupeesShort(s.construction.totals.paid)} of {rupeesShort(s.construction.totals.budget)}</Muted>
          {s.construction.currentStage && <Body>{s.construction.currentStage.name}: {s.construction.currentStage.completionPct}%</Body>}
          {s.construction.projectedCompletion && <Muted>Finish {formatDate(s.construction.projectedCompletion)}{s.construction.delayDays && s.construction.delayDays > 0 ? ` (${s.construction.delayDays} days late)` : ""}</Muted>}
          {s.construction.alerts.slice(0, 2).map((a, i) => <Banner key={i} tone={a.severity === "high" ? "bad" : "warn"}>{a.message}</Banner>)}
        </Card>
      )}
    </Screen>
  );
}

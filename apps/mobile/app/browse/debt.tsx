import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { FormSheet, confirmDelete } from "@/components/form";
import { Body, Button, Card, CardTitle, ErrorText, Hero, IconChip, KV, Loading, Muted, PageHead, Pill, Row, Screen, LinkButton } from "@/components/ui";
import { useActions } from "@/lib/actions";
import { DEBT_FIELDS, paymentFields, type Debt } from "@/lib/debts";
import { todayYmd } from "@/lib/forms";
import { CATEGORY_LABELS, formatDate, formatMonth, rupees } from "@/lib/format";
import { useApi, useSession } from "@/lib/session";

interface Payment { id: string; kind: string; paidDate: string | null; dueDate: string | null; amount: number; principal: number; interest: number; status: string }
interface Schedule { emi: number; totalInterest: number; completionMonth: string | null; floatingRateNote: string | null; rows: { month: string; interest: number; principal: number; closingBalance: number }[] }
const KIND: Record<string, string> = { EMI: "EMI", INTEREST_ONLY: "Interest only", PREPAYMENT: "Prepayment", MANUAL: "Other payment" };

export default function DebtDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { api } = useSession();
  const debt = useApi<Debt>(`/debts/${id}`);
  const payments = useApi<Payment[]>(`/debts/${id}/payments`);
  const refresh = async () => { await Promise.all([debt.reload(), payments.reload()]); };
  const { error, run } = useActions(refresh);
  const [editing, setEditing] = useState(false);
  const [paying, setPaying] = useState(false);
  const [schedule, setSchedule] = useState<Schedule | null>(null);
  const [account, setAccount] = useState<string | null>(null);

  const d = debt.data;
  if (debt.error) return <Screen><ErrorText>{debt.error}</ErrorText></Screen>;
  if (!d) return <Loading />;
  const monthly = d.emiAmount ?? d.interestOnlyAmount;
  const repaid = d.originalPrincipal ? Math.max(0, d.originalPrincipal - d.outstandingPrincipal) : null;
  const loadSchedule = () => run(async () => setSchedule(await api<Schedule>(`/debts/${id}/schedule`)));

  return (
    <Screen onRefresh={refresh} refreshing={debt.loading}>
      <Stack.Screen options={{ title: d.name }} />
      <PageHead title={d.name} subtitle={`${CATEGORY_LABELS[d.category] ?? d.category}${d.lender ? ` · ${d.lender}` : ""}`} />
      {d.closedAt ? <Pill tone="good">Closed</Pill> : null}
      {error ? <ErrorText>{error}</ErrorText> : null}
      <Row style={{ flexWrap: "wrap", alignItems: "stretch" }}>
        <Hero tone="hot" icon="card" label="Owed now" value={rupees(d.outstandingPrincipal)} sub={repaid !== null ? `${rupees(repaid)} repaid of ${rupees(d.originalPrincipal)}` : undefined} />
        <Hero tone="cool" icon="trending-up" label="Interest rate" value={d.annualRatePct !== null ? `${d.annualRatePct}%` : "—"} sub={d.rateType === "FLOATING" ? "Floating: can change" : "Fixed"} />
        <Hero tone="teal" icon="wallet" label="Monthly payment" value={rupees(monthly)} sub={`${d.emiDueDay ? `Due on day ${d.emiDueDay}` : "No due day set"}${d.othersPayMonthly ? ` · family pays ${rupees(d.othersPayMonthly)}` : ""}`} />
      </Row>

      <Card>
        <CardTitle icon="information-circle" tone="gold">Details</CardTitle>
        <KV label="Account" value={account ?? d.accountNumberMasked ?? "—"} />
        {d.accountNumberMasked && !account ? <View style={{ alignSelf: "flex-start" }}><LinkButton title="Show full number" onPress={() => run(async () => setAccount((await api<{ accountNumber: string }>(`/debts/${id}/account-number`)).accountNumber))} /></View> : null}
        {d.tenureMonths ? <KV label="Tenure" value={`${d.tenureMonths} months`} /> : null}
        {d.maturityDate ? <KV label="Ends on" value={formatDate(d.maturityDate)} /> : null}
        {d.collateral ? <KV label="Collateral" value={d.collateral} /> : null}
        {d.notes ? <Muted>{d.notes}</Muted> : null}
        <Row style={{ justifyContent: "flex-start", gap: 12, marginTop: 4 }}>
          <LinkButton title="Edit" onPress={() => setEditing(true)} />
          {!d.closedAt ? <LinkButton title="Mark as closed" onPress={() => confirmDelete("this loan as closed", () => run(async () => { await api(`/debts/${id}/close`, { method: "POST" }); router.back(); }), "It moves out of your open debts and its reminders stop.")} /> : null}
          <LinkButton tone="bad" title="Delete" onPress={() => confirmDelete(d.name, () => run(async () => { await api(`/debts/${id}`, { method: "DELETE" }); router.back(); }))} />
        </Row>
      </Card>

      <Card>
        <Row>
          <CardTitle icon="cash" tone="teal">Payments</CardTitle>
          <View><Button title="Record" onPress={() => setPaying(true)} /></View>
        </Row>
        {payments.data?.length === 0 && <Muted>No payments recorded.</Muted>}
        {payments.data?.map((p) => (
          <Row key={p.id} style={{ paddingVertical: 4, alignItems: "flex-start" }}>
            <IconChip name="checkmark-circle" tone="teal" size={32} />
            <View style={{ flex: 1 }}>
              <Body style={{ fontWeight: "600" }}>{rupees(p.amount)} · {KIND[p.kind] ?? p.kind}</Body>
              <Muted>{formatDate(p.paidDate ?? p.dueDate)} · principal {rupees(p.principal)}, interest {rupees(p.interest)}{p.status !== "PAID" ? ` · ${p.status.toLowerCase()}` : ""}</Muted>
            </View>
            <LinkButton tone="bad" title="Remove" onPress={() => confirmDelete("this payment", () => run(() => api(`/payments/${p.id}`, { method: "DELETE" })), "The balance and history are recalculated.")} />
          </Row>
        ))}
      </Card>

      <Card>
        <Row><CardTitle icon="list" tone="cool">Repayment schedule</CardTitle>{!schedule ? <View><Button kind="plain" title="Show" onPress={loadSchedule} /></View> : null}</Row>
        {schedule ? (
          <>
            <Body>Closes in <Body style={{ fontWeight: "700" }}>{formatMonth(schedule.completionMonth)}</Body> with {rupees(schedule.totalInterest)} more interest at {rupees(schedule.emi)} a month.</Body>
            {schedule.floatingRateNote ? <Muted>{schedule.floatingRateNote}</Muted> : null}
            {schedule.rows.slice(0, 12).map((r) => (
              <Row key={r.month} style={{ paddingVertical: 2 }}><Muted>{formatMonth(r.month)}</Muted><Muted>int {rupees(r.interest)} · bal {rupees(r.closingBalance)}</Muted></Row>
            ))}
            {schedule.rows.length > 12 ? <Muted>First 12 of {schedule.rows.length} months.</Muted> : null}
          </>
        ) : null}
      </Card>

      <FormSheet visible={editing} title="Edit debt" fields={DEBT_FIELDS} record={d as unknown as Record<string, unknown>} onClose={() => setEditing(false)}
        onSubmit={async (body) => { await api(`/debts/${id}`, { method: "PATCH", body }); await refresh(); }} />
      <FormSheet visible={paying} title="Record a payment" fields={paymentFields(monthly, todayYmd())} record={null} onClose={() => setPaying(false)}
        note={monthly ? `Usual payment ${rupees(monthly)}.` : undefined}
        onSubmit={async (body) => { await api(`/debts/${id}/payments`, { method: "POST", body }); await refresh(); }} />
    </Screen>
  );
}

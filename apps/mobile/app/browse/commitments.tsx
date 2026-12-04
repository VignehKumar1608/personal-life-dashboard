import { Stack } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { FormSheet, confirmDelete } from "@/components/form";
import { Body, Card, ErrorText, Loading, LinkButton, Muted, PageHead, Pill, Row, Screen, useTheme } from "@/components/ui";
import { useActions } from "@/lib/actions";
import { formatDate, formatMonth, rupees } from "@/lib/format";
import { COMMITMENT_CATEGORIES, COMMITMENT_FIELDS, COMMITMENT_FREQUENCIES, PAY_FIELDS } from "@/lib/modules";
import { useApi, useSession } from "@/lib/session";

interface Commitment { id: string; title: string; category: string; amount: number; frequency: string; dueDay: number; anchorMonth: string | null; active: boolean; notes: string | null }
interface Item extends Commitment { dueDate: string; status: "paid" | "due" | "overdue"; paidAmount: number | null; paidOn: string | null }
interface MonthData { month: string; items: Item[]; others: Commitment[]; totals: { planned: number; paid: number; remaining: number; count: number; paidCount: number; overdueCount: number } }

const label = (pairs: [string, string][], k: string) => pairs.find(([c]) => c === k)?.[1] ?? k;
const shift = (ym: string, n: number) => {
  const [y, m] = ym.split("-").map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};
const nowMonth = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 7);

export default function Commitments() {
  const t = useTheme();
  const { api } = useSession();
  const [month, setMonth] = useState(nowMonth);
  const { data, error, loading, reload } = useApi<MonthData>(`/commitments?month=${month}`);
  const { error: actionError, run } = useActions(reload);
  const [editing, setEditing] = useState<Commitment | "new" | null>(null);
  const [paying, setPaying] = useState<Item | null>(null);

  const nav = (txt: string, n: number) => (
    <Pressable accessibilityRole="button" accessibilityLabel={n < 0 ? "Previous month" : "Next month"} onPress={() => setMonth(shift(month, n))} hitSlop={10}
      style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: t.card, alignItems: "center", justifyContent: "center" }}><Body style={{ fontWeight: "800" }}>{txt}</Body></Pressable>
  );
  const tot = data?.totals;

  return (
    <Screen onRefresh={reload} refreshing={loading}>
      <Stack.Screen options={{ title: "Commitments" }} />
      <PageHead title="Monthly commitments" subtitle="Bills, fees and renewals. Mark each paid." action={{ label: "Add", onPress: () => setEditing("new") }} />
      <Row style={{ justifyContent: "center", gap: 16 }}>{nav("‹", -1)}<Body style={{ fontWeight: "800", minWidth: 110, textAlign: "center" }}>{formatMonth(month)}</Body>{nav("›", 1)}</Row>
      {(error || actionError) && <ErrorText>{actionError ?? error}</ErrorText>}
      {loading && !data ? <Loading /> : null}
      {tot && (
        <Card>
          <Muted>Left to pay</Muted>
          <Body style={{ fontSize: 30, fontWeight: "800" }}>{rupees(tot.remaining)}</Body>
          <Muted>{tot.paidCount} of {tot.count} paid · {rupees(tot.paid)} of {rupees(tot.planned)}{tot.overdueCount ? ` · ${tot.overdueCount} overdue` : ""}</Muted>
        </Card>
      )}
      {data?.items.length === 0 && <Card><Muted>Nothing due this month.</Muted></Card>}
      {data?.items.map((c) => (
        <Card key={c.id}>
          <Row style={{ alignItems: "flex-start" }}>
            <View style={{ flex: 1, gap: 2 }}>
              <Body style={{ fontWeight: "700", textDecorationLine: c.status === "paid" ? "line-through" : "none" }}>{c.title}</Body>
              <Muted>{label(COMMITMENT_CATEGORIES, c.category)} · due {formatDate(c.dueDate)}{c.status === "paid" ? ` · paid ${formatDate(c.paidOn)}` : ""}</Muted>
              <Row style={{ justifyContent: "flex-start", gap: 6 }}>
                <Pill tone={c.status === "paid" ? "good" : c.status === "overdue" ? "bad" : undefined}>{c.status === "paid" ? "Paid" : c.status === "overdue" ? "Overdue" : "Due"}</Pill>
                <Muted>{label(COMMITMENT_FREQUENCIES, c.frequency)}</Muted>
              </Row>
            </View>
            <Body style={{ fontWeight: "800" }}>{rupees(c.paidAmount ?? c.amount)}</Body>
          </Row>
          <Row style={{ justifyContent: "flex-end", gap: 14 }}>
            {c.status === "paid"
              ? <LinkButton title="Undo" onPress={() => run(() => api(`/commitments/${c.id}/pay?month=${month}`, { method: "DELETE" }))} />
              : <LinkButton title="Mark paid" onPress={() => setPaying(c)} />}
            <LinkButton title="Edit" onPress={() => setEditing(c)} />
          </Row>
        </Card>
      ))}
      {data && data.others.length > 0 && (
        <View style={{ gap: 8 }}>
          <Body style={{ fontWeight: "800", paddingHorizontal: 4 }}>Not due this month</Body>
          {data.others.map((c) => (
            <Card key={c.id}>
              <Row>
                <View style={{ flex: 1 }}>
                  <Body style={{ fontWeight: "600" }}>{c.title}{c.active ? "" : " (off)"}</Body>
                  <Muted>{label(COMMITMENT_FREQUENCIES, c.frequency)}{c.anchorMonth ? ` from ${formatMonth(c.anchorMonth)}` : ""} · {rupees(c.amount)}</Muted>
                </View>
                <LinkButton title="Edit" onPress={() => setEditing(c)} />
                <LinkButton tone="bad" title="Delete" onPress={() => confirmDelete(c.title, () => run(() => api(`/commitments/${c.id}`, { method: "DELETE" })))} />
              </Row>
            </Card>
          ))}
        </View>
      )}
      <FormSheet visible={editing !== null} title={editing === "new" ? "New commitment" : "Edit commitment"} fields={COMMITMENT_FIELDS}
        record={editing && editing !== "new" ? (editing as unknown as Record<string, unknown>) : null} onClose={() => setEditing(null)}
        onSubmit={async (body) => {
          if (editing === "new") await api("/commitments", { method: "POST", body });
          else if (editing) await api(`/commitments/${editing.id}`, { method: "PATCH", body });
          await reload();
        }} />
      <FormSheet visible={paying !== null} title={paying ? `Pay ${paying.title}` : "Pay"} fields={PAY_FIELDS} record={paying ? { amount: paying.amount } : null} onClose={() => setPaying(null)}
        onSubmit={async (body) => { if (paying) await api(`/commitments/${paying.id}/pay`, { method: "POST", body: { month, amount: body.amount } }); await reload(); }} />
    </Screen>
  );
}

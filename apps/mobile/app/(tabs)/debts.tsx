import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { Body, Card, ErrorText, IconChip, Loading, Muted, PageHead, Pill, Row, Screen, useTheme } from "@/components/ui";
import { FormSheet } from "@/components/form";
import { DEBT_FIELDS, type Debt } from "@/lib/debts";
import { CATEGORY_LABELS, rupees, rupeesShort } from "@/lib/format";
import { useApi, useSession } from "@/lib/session";

export default function Debts() {
  const t = useTheme();
  const router = useRouter();
  const { api } = useSession();
  const { data, error, loading, reload } = useApi<Debt[]>("/debts");
  const [adding, setAdding] = useState(false);
  if (loading && !data) return <Loading />;
  if (!data) return <Screen onRefresh={reload}><ErrorText>{error ?? "Could not load"}</ErrorText></Screen>;
  const open = data.filter((d) => !d.closedAt).sort((a, b) => b.outstandingPrincipal - a.outstandingPrincipal);
  const total = open.reduce((s, d) => s + d.outstandingPrincipal, 0);
  return (
    <Screen onRefresh={reload} refreshing={loading}>
      <PageHead title="Debts" subtitle={`${open.length} open · ${rupeesShort(total)} owed`} action={{ label: "Add", onPress: () => setAdding(true) }} />
      {open.length === 0 && <Card><Muted>No debts recorded yet. Tap Add to start.</Muted></Card>}
      {open.map((d) => {
        const pay = d.emiAmount ?? d.interestOnlyAmount;
        return (
          <Pressable key={d.id} accessibilityRole="button" accessibilityLabel={`Open ${d.name}`} onPress={() => router.push({ pathname: "/browse/debt", params: { id: d.id } })}>
            <Card>
              <Row>
                <IconChip name="card" tone={d.annualRatePct !== null && d.annualRatePct >= 18 ? "bad" : "cool"} />
                <View style={{ flex: 1 }}>
                  <Body style={{ fontWeight: "700" }}>{d.name}</Body>
                  <Muted>{CATEGORY_LABELS[d.category] ?? d.category}{d.lender ? ` · ${d.lender}` : ""}</Muted>
                </View>
                <View style={{ alignItems: "flex-end" }}>
                  <Body style={{ fontWeight: "700" }}>{rupeesShort(d.outstandingPrincipal)}</Body>
                  <Ionicons name="chevron-forward" size={16} color={t.muted} />
                </View>
              </Row>
              <Row style={{ justifyContent: "flex-start", flexWrap: "wrap", gap: 8 }}>
                {d.annualRatePct !== null ? <Pill tone={d.annualRatePct >= 18 ? "bad" : undefined}>{d.annualRatePct}% a year</Pill> : <Pill tone="warn">Rate missing</Pill>}
                <Muted>{pay ? `${rupees(pay)} a month${d.emiDueDay ? ` · day ${d.emiDueDay}` : ""}` : "Monthly payment not set"}</Muted>
              </Row>
            </Card>
          </Pressable>
        );
      })}
      <FormSheet visible={adding} title="New debt" fields={DEBT_FIELDS} note="Only name, type and amount owed are required. Add the rest when you have it."
        onClose={() => setAdding(false)} onSubmit={async (body) => { await api("/debts", { method: "POST", body }); await reload(); }} />
    </Screen>
  );
}

import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { Card, ErrorText, Loading, Muted, PageHead, Row, Screen, T, useTheme } from "@/components/ui";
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
      {open.map((d, n) => {
        const pay = d.emiAmount ?? d.interestOnlyAmount;
        // Cards rotate through the palette like the course cards: dark, lavender, peach, mustard, coral.
        const look = [
          { bg: t.bar, fg: "#ffffff", sub: "rgba(255,255,255,0.72)", chip: "rgba(255,255,255,0.18)" },
          { bg: t.lavender, fg: "#1d1a2b", sub: "rgba(29,26,43,0.7)", chip: "rgba(255,255,255,0.45)" },
          { bg: t.peach, fg: "#1d1a2b", sub: "rgba(29,26,43,0.7)", chip: "rgba(255,255,255,0.55)" },
          { bg: t.mustard, fg: "#1d1a2b", sub: "rgba(29,26,43,0.7)", chip: "rgba(255,255,255,0.45)" },
          { bg: t.coral, fg: "#ffffff", sub: "rgba(255,255,255,0.85)", chip: "rgba(255,255,255,0.25)" },
        ][n % 5]!;
        return (
          <Pressable key={d.id} accessibilityRole="button" accessibilityLabel={`Open ${d.name}`} onPress={() => router.push({ pathname: "/browse/debt", params: { id: d.id } })}
            style={{ backgroundColor: look.bg, borderRadius: 32, padding: 20, gap: 8, overflow: "hidden" }}>
            <Row>
              <View style={{ backgroundColor: look.chip, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4 }}>
                <T style={{ color: look.fg, fontSize: 12, fontWeight: "800" }}>{CATEGORY_LABELS[d.category] ?? d.category}</T>
              </View>
              {d.annualRatePct !== null
                ? <T style={{ color: look.fg, fontSize: 12, fontWeight: "800" }}>{d.annualRatePct}% a year</T>
                : <T style={{ color: look.fg, fontSize: 12, fontWeight: "800" }}>Rate missing</T>}
            </Row>
            <T style={{ color: look.fg, fontSize: 20, fontWeight: "800" }} numberOfLines={2}>{d.name}</T>
            <T style={{ color: look.sub, fontSize: 12, fontWeight: "600" }}>{d.lender ? `${d.lender} · ` : ""}{pay ? `${rupees(pay)} a month${d.emiDueDay ? ` · day ${d.emiDueDay}` : ""}` : "Monthly payment not set"}</T>
            <Row style={{ alignItems: "flex-end" }}>
              <View>
                <T style={{ color: look.sub, fontSize: 12, fontWeight: "700" }}>Owed now</T>
                <T style={{ color: look.fg, fontSize: 34, fontWeight: "800", letterSpacing: -1 }}>{rupeesShort(d.outstandingPrincipal)}</T>
              </View>
              <View style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: look.fg === "#ffffff" ? "#fffdf6" : t.bar, alignItems: "center", justifyContent: "center" }}>
                <Ionicons name="arrow-forward" size={20} color={look.fg === "#ffffff" ? "#1d1a2b" : "#ffffff"} />
              </View>
            </Row>
          </Pressable>
        );
      })}
      <FormSheet visible={adding} title="New debt" fields={DEBT_FIELDS} note="Only name, type and amount owed are required. Add the rest when you have it."
        onClose={() => setAdding(false)} onSubmit={async (body) => { await api("/debts", { method: "POST", body }); await reload(); }} />
    </Screen>
  );
}

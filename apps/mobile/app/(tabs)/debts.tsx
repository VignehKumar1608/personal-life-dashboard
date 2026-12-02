import { View } from "react-native";
import { Body, Card, ErrorText, Loading, Muted, Row, Screen } from "@/components/ui";
import { CATEGORY_LABELS, rupees, rupeesShort } from "@/lib/format";
import { useApi } from "@/lib/session";

interface Debt { id: string; name: string; category: string; outstandingPrincipal: number; annualRatePct: number | null; emiAmount: number | null; interestOnlyAmount: number | null; emiDueDay: number | null; closedAt: string | null }

export default function Debts() {
  const { data, error, loading, reload } = useApi<Debt[]>("/debts");
  if (loading && !data) return <Loading />;
  if (!data) return <Screen onRefresh={reload}><ErrorText>{error ?? "Could not load"}</ErrorText></Screen>;
  const open = data.filter((d) => !d.closedAt);
  const total = open.reduce((s, d) => s + d.outstandingPrincipal, 0);
  return (
    <Screen onRefresh={reload} refreshing={loading}>
      <Muted>Total owed {rupeesShort(total)} across {open.length} debts</Muted>
      {open.sort((a, b) => b.outstandingPrincipal - a.outstandingPrincipal).map((d) => {
        const pay = d.emiAmount ?? d.interestOnlyAmount;
        return (
          <Card key={d.id}>
            <Row>
              <View style={{ flex: 1 }}><Body style={{ fontWeight: "600" }}>{d.name}</Body><Muted>{CATEGORY_LABELS[d.category] ?? d.category}{d.annualRatePct !== null ? ` · ${d.annualRatePct}% a year` : " · rate missing"}</Muted></View>
              <Body style={{ fontWeight: "700" }}>{rupeesShort(d.outstandingPrincipal)}</Body>
            </Row>
            <Muted>{pay ? `${rupees(pay)} a month${d.emiDueDay ? `, due on the ${d.emiDueDay}${suffix(d.emiDueDay)}` : ""}` : "Monthly payment not set"}</Muted>
          </Card>
        );
      })}
    </Screen>
  );
}

const suffix = (n: number) => (n % 100 >= 11 && n % 100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th");

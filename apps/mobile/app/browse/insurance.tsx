import { Stack } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { FormSheet, confirmDelete } from "@/components/form";
import { Body, Card, ErrorText, IconChip, KV, LinkButton, Loading, Muted, PageHead, Pill, Row, Screen } from "@/components/ui";
import { useActions } from "@/lib/actions";
import { todayYmd } from "@/lib/forms";
import { formatDate, rupees, rupeesShort } from "@/lib/format";
import { nextYear, POLICY_FIELDS, POLICY_LABELS } from "@/lib/modules";
import { useApi, useSession } from "@/lib/session";

interface Policy {
  id: string; name: string; provider: string; category: string; policyNumberMasked: string | null; hasNominee: boolean; insuredMembers: string[];
  coverAmount: number | null; premiumAmount: number | null; premiumFrequency: string | null; renewalDate: string | null; reminderOffsets: number[];
  customerCare: string | null; coverageNote: string | null; policyholder: string | null;
}

function daysUntil(iso: string | null): number | null {
  if (!iso) return null;
  const today = new Date(`${todayYmd()}T00:00:00Z`);
  return Math.round((new Date(`${iso.slice(0, 10)}T00:00:00Z`).getTime() - today.getTime()) / 86_400_000);
}

export default function Insurance() {
  const { api } = useSession();
  const { data, error, loading, reload } = useApi<Policy[]>("/policies");
  const { error: actionError, run } = useActions(reload);
  const [editing, setEditing] = useState<Policy | "new" | null>(null);
  const [paying, setPaying] = useState<Policy | null>(null);
  const [secret, setSecret] = useState<Record<string, { policyNumber: string | null; nominee: string | null }>>({});

  return (
    <Screen onRefresh={reload} refreshing={loading}>
      <Stack.Screen options={{ title: "Insurance" }} />
      <PageHead title="Insurance" subtitle="Policy numbers and nominees are stored encrypted." action={{ label: "Add", onPress: () => setEditing("new") }} />
      {(error || actionError) && <ErrorText>{actionError ?? error}</ErrorText>}
      {loading && !data ? <Loading /> : null}
      {data?.length === 0 && <Card><Muted>No policies recorded yet.</Muted></Card>}
      {data?.map((p) => {
        const days = daysUntil(p.renewalDate);
        const s = secret[p.id];
        return (
          <Card key={p.id}>
            <Row style={{ alignItems: "flex-start" }}>
              <IconChip name="shield-checkmark" tone="cool" />
              <View style={{ flex: 1 }}><Body style={{ fontWeight: "700" }}>{p.name}</Body><Muted>{p.provider} · {POLICY_LABELS[p.category] ?? p.category}</Muted></View>
              {days !== null ? <Pill tone={days < 0 ? "bad" : days <= 30 ? "warn" : undefined}>{days < 0 ? `${-days}d overdue` : days === 0 ? "Today" : `${days}d`}</Pill> : null}
            </Row>
            <KV label="Cover" value={rupeesShort(p.coverAmount)} />
            <KV label="Premium" value={`${rupees(p.premiumAmount)}${p.premiumFrequency ? ` ${p.premiumFrequency.replace("_", "-")}` : ""}`} />
            <KV label="Renewal" value={formatDate(p.renewalDate)} />
            {p.insuredMembers.length > 0 ? <KV label="Covers" value={p.insuredMembers.join(", ")} /> : null}
            <KV label="Policy no." value={s?.policyNumber ?? p.policyNumberMasked ?? "—"} />
            {p.hasNominee ? <KV label="Nominee" value={s ? s.nominee ?? "—" : "Hidden"} /> : null}
            {p.customerCare ? <KV label="Customer care" value={p.customerCare} /> : null}
            <Row style={{ justifyContent: "flex-start", gap: 12, flexWrap: "wrap" }}>
              {(p.policyNumberMasked || p.hasNominee) && !s ? <LinkButton title="Show details" onPress={() => run(async () => { const v = await api<{ policyNumber: string | null; nominee: string | null }>(`/policies/${p.id}/sensitive`); setSecret((o) => ({ ...o, [p.id]: v })); })} /> : null}
              {p.renewalDate ? <LinkButton title="Mark renewal paid" onPress={() => setPaying(p)} /> : null}
              <LinkButton title="Edit" onPress={() => setEditing(p)} />
              <LinkButton tone="bad" title="Delete" onPress={() => confirmDelete(p.name, () => run(() => api(`/policies/${p.id}`, { method: "DELETE" })), "Its renewal reminders are removed too.")} />
            </Row>
          </Card>
        );
      })}
      <FormSheet visible={editing !== null} title={editing === "new" ? "New policy" : "Edit policy"} fields={POLICY_FIELDS} record={editing && editing !== "new" ? (editing as unknown as Record<string, unknown>) : null}
        onClose={() => setEditing(null)}
        onSubmit={async (body) => {
          if (editing === "new") await api("/policies", { method: "POST", body });
          else if (editing) await api(`/policies/${editing.id}`, { method: "PATCH", body });
          await reload();
        }} />
      <FormSheet visible={paying !== null} title="Mark renewal paid" submitLabel="Save payment" onClose={() => setPaying(null)}
        fields={[{ key: "next", label: "Next renewal date", type: "date", defaultValue: paying?.renewalDate ? nextYear(paying.renewalDate.slice(0, 10)) : "" }]}
        note={paying ? `Records ${rupees(paying.premiumAmount)} paid today and moves the renewal on.` : undefined}
        onSubmit={async (b) => {
          if (!paying?.renewalDate) return;
          await api(`/policies/${paying.id}/premiums`, { method: "POST", body: { dueDate: paying.renewalDate.slice(0, 10), paidDate: todayYmd(), amount: paying.premiumAmount ?? 0, status: "PAID", ...(b.next ? { nextRenewalDate: b.next } : {}) } });
          await reload();
        }} />
    </Screen>
  );
}

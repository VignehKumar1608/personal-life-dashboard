import { Stack } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { FormSheet, confirmDelete } from "@/components/form";
import { Banner, Body, Card, CardTitle, ErrorText, LinkButton, Loading, Muted, PageHead, Pill, Row, Screen } from "@/components/ui";
import { useActions } from "@/lib/actions";
import { formatDate } from "@/lib/format";
import { APPLICATION_FIELDS, CERT_FIELDS } from "@/lib/modules";
import { stageLabel } from "@/lib/more";
import { useApi, useSession } from "@/lib/session";

interface App { id: string; company: string; role: string; stage: string; appliedOn: string | null; nextStep: string | null; nextStepOn: string | null; notes: string | null; open: boolean; overdue: boolean }
interface Cert { id: string; name: string; issuer: string | null; issuedOn: string | null; expiresOn: string | null; expired: boolean; expiringSoon: boolean }
type Sheet = { kind: "app"; rec: App | null } | { kind: "cert"; rec: Cert | null } | null;

export default function Career() {
  const { api } = useSession();
  const [show, setShow] = useState<"open" | "closed">("open");
  const apps = useApi<App[]>(`/career/applications?status=${show}`);
  const certs = useApi<Cert[]>("/career/certifications");
  const refresh = async () => { await Promise.all([apps.reload(), certs.reload()]); };
  const { error: actionError, run } = useActions(refresh);
  const [sheet, setSheet] = useState<Sheet>(null);

  if (!certs.data) return certs.error ? <Screen onRefresh={refresh}><ErrorText>{certs.error}</ErrorText></Screen> : <Loading />;
  const record = sheet?.rec ? (sheet.rec as unknown as Record<string, unknown>) : null;
  const submit = async (body: Record<string, unknown>) => {
    if (!sheet) return;
    const base = sheet.kind === "app" ? "/career/applications" : "/career/certifications";
    await api(sheet.rec ? `${base}/${sheet.rec.id}` : base, { method: sheet.rec ? "PATCH" : "POST", body });
    await refresh();
  };

  return (
    <Screen onRefresh={refresh} refreshing={apps.loading}>
      <Stack.Screen options={{ title: "Career" }} />
      <PageHead title="Career" subtitle="Job applications and certifications." />
      {(actionError || apps.error) && <ErrorText>{actionError ?? apps.error}</ErrorText>}
      {certs.data.filter((c) => c.expired || c.expiringSoon).map((c) => <Banner key={c.id} tone={c.expired ? "bad" : "warn"}>{c.name} {c.expired ? "expired" : "expires"} {formatDate(c.expiresOn)}.</Banner>)}

      <Card>
        <Row><CardTitle icon="briefcase" tone="gold">Applications</CardTitle><LinkButton title="+ Add" onPress={() => setSheet({ kind: "app", rec: null })} /></Row>
        <Row style={{ justifyContent: "flex-start", gap: 14 }}>
          <LinkButton title={show === "open" ? "● In progress" : "In progress"} onPress={() => setShow("open")} />
          <LinkButton title={show === "closed" ? "● Closed" : "Closed"} onPress={() => setShow("closed")} />
        </Row>
        {apps.data?.length === 0 && <Muted>{show === "open" ? "Nothing in progress." : "Nothing closed yet."}</Muted>}
        {apps.data?.map((x) => (
          <View key={x.id} style={{ marginTop: 8, gap: 2 }}>
            <Body style={{ fontWeight: "600" }}>{x.company} · {x.role}</Body>
            <Muted>{stageLabel(x.stage)}{x.nextStepOn ? ` · ${x.nextStep || "Next step"} on ${formatDate(x.nextStepOn)}` : ""}</Muted>
            {x.overdue ? <View style={{ alignSelf: "flex-start" }}><Pill tone="bad">Next step date passed</Pill></View> : null}
            <Row style={{ justifyContent: "flex-end", gap: 12 }}>
              <LinkButton title="Edit" onPress={() => setSheet({ kind: "app", rec: x })} />
              <LinkButton tone="bad" title="Delete" onPress={() => confirmDelete(`${x.company} application`, () => run(() => api(`/career/applications/${x.id}`, { method: "DELETE" })))} />
            </Row>
          </View>
        ))}
      </Card>

      <Card>
        <Row><CardTitle icon="ribbon" tone="teal">Certifications</CardTitle><LinkButton title="+ Add" onPress={() => setSheet({ kind: "cert", rec: null })} /></Row>
        {certs.data.length === 0 && <Muted>None added.</Muted>}
        {certs.data.map((c) => (
          <View key={c.id} style={{ marginTop: 8, gap: 2 }}>
            <Body style={{ fontWeight: "600" }}>{c.name}</Body>
            <Muted>{c.issuer ? `${c.issuer} · ` : ""}{c.expiresOn ? `Expires ${formatDate(c.expiresOn)}` : "Does not expire"}</Muted>
            <Row style={{ justifyContent: "flex-end", gap: 12 }}>
              <LinkButton title="Edit" onPress={() => setSheet({ kind: "cert", rec: c })} />
              <LinkButton tone="bad" title="Delete" onPress={() => confirmDelete(c.name, () => run(() => api(`/career/certifications/${c.id}`, { method: "DELETE" })))} />
            </Row>
          </View>
        ))}
      </Card>

      <FormSheet visible={sheet !== null} title={sheet?.kind === "cert" ? (sheet.rec ? "Edit certification" : "New certification") : sheet?.rec ? "Edit application" : "New application"}
        fields={sheet?.kind === "cert" ? CERT_FIELDS : APPLICATION_FIELDS} record={record} onClose={() => setSheet(null)} onSubmit={submit} />
    </Screen>
  );
}

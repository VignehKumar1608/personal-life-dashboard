import { Stack } from "expo-router";
import { View } from "react-native";
import { Banner, Body, Card, ErrorText, H, Loading, Muted, Screen } from "@/components/ui";
import { formatDate } from "@/lib/format";
import { stageLabel } from "@/lib/more";
import { useApi } from "@/lib/session";

interface App { id: string; company: string; role: string; stage: string; nextStep: string | null; nextStepOn: string | null; overdue: boolean }
interface Cert { id: string; name: string; expiresOn: string | null; expired: boolean; expiringSoon: boolean }

export default function Career() {
  const apps = useApi<App[]>("/career/applications?status=open");
  const certs = useApi<Cert[]>("/career/certifications");
  if (!apps.data || !certs.data) return apps.error ? <Screen onRefresh={apps.reload}><ErrorText>{apps.error}</ErrorText></Screen> : <Loading />;
  const refresh = async () => { await Promise.all([apps.reload(), certs.reload()]); };
  return (
    <Screen onRefresh={refresh} refreshing={apps.loading}>
      <Stack.Screen options={{ title: "Career" }} />
      {certs.data.filter((c) => c.expired || c.expiringSoon).map((c) => <Banner key={c.id} tone={c.expired ? "bad" : "warn"}>{c.name} {c.expired ? "expired" : "expires"} {formatDate(c.expiresOn)}.</Banner>)}
      <Card>
        <H>Applications in progress</H>
        {apps.data.length === 0 && <Muted>Nothing in progress.</Muted>}
        {apps.data.map((a) => (
          <View key={a.id} style={{ marginTop: 6 }}>
            <Body style={{ fontWeight: "600" }}>{a.company} · {a.role}</Body>
            <Muted>{stageLabel(a.stage)}{a.nextStepOn ? ` · ${a.nextStep || "Next step"} on ${formatDate(a.nextStepOn)}${a.overdue ? " (passed)" : ""}` : ""}</Muted>
          </View>
        ))}
      </Card>
      <Card>
        <H>Certifications</H>
        {certs.data.length === 0 && <Muted>None added.</Muted>}
        {certs.data.map((c) => (
          <View key={c.id} style={{ marginTop: 6 }}>
            <Body style={{ fontWeight: "600" }}>{c.name}</Body>
            <Muted>{c.expiresOn ? `Expires ${formatDate(c.expiresOn)}` : "Does not expire"}</Muted>
          </View>
        ))}
      </Card>
      <Muted>Add or change these on the web.</Muted>
    </Screen>
  );
}

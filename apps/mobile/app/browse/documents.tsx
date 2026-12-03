import * as DocumentPicker from "expo-document-picker";
import { Stack } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { FormSheet, confirmDelete } from "@/components/form";
import { Body, Card, ErrorText, Input, LinkButton, Muted, PageHead, Pill, Row, Screen, useTheme } from "@/components/ui";
import { useActions } from "@/lib/actions";
import { formatDate } from "@/lib/format";
import { DOC_CATEGORIES, DOC_FIELDS, DOC_LABEL } from "@/lib/modules";
import { downloadToCache, shareFile, viewFile } from "@/lib/files";
import { useApi, useSession } from "@/lib/session";

interface Doc {
  id: string; title: string; category: string; description: string | null; relatedPerson: string | null; tags: string[]; expiryDate: string | null;
  current: { version: number; fileName: string; mimeType: string; sizeBytes: number } | null; contentMatch: string | null;
}
type Sheet = { kind: "edit"; rec: Doc } | { kind: "upload"; file: DocumentPicker.DocumentPickerAsset } | null;

const size = (b: number) => (b >= 1_048_576 ? `${(b / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const daysTo = (iso: string) => Math.round((new Date(`${iso.slice(0, 10)}T00:00:00Z`).getTime() - Date.now()) / 86_400_000);

export default function Documents() {
  const t = useTheme();
  const { api, fileAccess } = useSession();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const qs = [q.trim() && `q=${encodeURIComponent(q.trim())}`, cat && `category=${cat}`].filter(Boolean).join("&");
  const { data, error, loading, reload } = useApi<Doc[]>(`/documents${qs ? `?${qs}` : ""}`);
  const { error: actionError, run, setError } = useActions(reload);
  const [sheet, setSheet] = useState<Sheet>(null);

  const pick = async () => {
    try {
      const r = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true, multiple: false, type: ["application/pdf", "image/*", "text/*", "application/vnd.openxmlformats-officedocument.*"] });
      if (!r.canceled && r.assets[0]) { setError(null); setSheet({ kind: "upload", file: r.assets[0] }); }
    } catch (e) { setError(e instanceof Error ? e.message : "Could not open the file picker"); }
  };

  const upload = async (file: DocumentPicker.DocumentPickerAsset, body: Record<string, unknown>) => {
    const form = new FormData();
    for (const [k, v] of Object.entries(body)) form.append(k, Array.isArray(v) ? v.join(",") : String(v));
    // React Native's FormData takes a { uri, name, type } object where the web takes a Blob.
    form.append("file", { uri: file.uri, name: file.name, type: file.mimeType ?? "application/octet-stream" } as unknown as Blob);
    await api("/documents", { method: "POST", body: form });
    await reload();
  };

  /** Downloads the current version to the phone, then opens it or offers to save it. */
  const openDoc = async (d: Doc, mode: "view" | "save") => {
    const acc = fileAccess();
    if (!d.current || !acc) return;
    setBusyId(d.id);
    setError(null);
    try {
      const file = await downloadToCache(`${acc.base}/documents/${d.id}/versions/${d.current.version}/file`, acc.token, d.current.fileName);
      if (mode === "view") {
        try { await viewFile(file, d.current.mimeType); }
        catch { await shareFile(file, d.current.mimeType); } // no viewer installed for this type: offer the share sheet instead
      } else await shareFile(file, d.current.mimeType);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not download the file");
    } finally {
      setBusyId(null);
    }
  };

  const fileTitle = sheet?.kind === "upload" ? sheet.file.name.replace(/\.[^.]+$/, "") : "";
  const fields = sheet?.kind === "upload" ? DOC_FIELDS.map((f) => (f.key === "title" ? { ...f, defaultValue: fileTitle } : f)) : DOC_FIELDS;

  return (
    <Screen onRefresh={reload} refreshing={loading}>
      <Stack.Screen options={{ title: "Documents" }} />
      <PageHead title="Documents" subtitle="Upload, search, open, download, edit and delete." action={{ label: "Upload", onPress: pick }} />
      <Input label="Search title, tags or text inside files" value={q} onChangeText={setQ} autoCapitalize="none" returnKeyType="search" />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {[["", "All"], ...DOC_CATEGORIES].map(([v, l]) => (
          <Pressable key={v || "all"} accessibilityRole="button" accessibilityState={{ selected: cat === v }} onPress={() => setCat(v)}
            style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: cat === v ? t.accent : t.line, backgroundColor: cat === v ? t.accent : t.card }}>
            <Body style={{ color: cat === v ? t.onAccent : t.text, fontSize: 13 }}>{l}</Body>
          </Pressable>
        ))}
      </ScrollView>
      {(error || actionError) && <ErrorText>{actionError ?? error}</ErrorText>}
      {data?.length === 0 && <Muted>{q || cat ? "Nothing matches." : "No documents yet."}</Muted>}
      {data?.map((d) => {
        const left = d.expiryDate ? daysTo(d.expiryDate) : null;
        return (
          <Card key={d.id}>
            <Body style={{ fontWeight: "600" }}>{d.title}</Body>
            <Muted>{DOC_LABEL[d.category] ?? d.category}{d.relatedPerson ? ` · ${d.relatedPerson}` : ""}{d.current ? ` · ${d.current.fileName} (${size(d.current.sizeBytes)})` : ""}</Muted>
            {d.description ? <Muted>{d.description}</Muted> : null}
            {d.contentMatch ? <Muted>“{d.contentMatch}”</Muted> : null}
            {d.tags.length > 0 && <Muted>{d.tags.map((x) => `#${x}`).join(" ")}</Muted>}
            <Row style={{ justifyContent: "flex-start", gap: 6 }}>
              {d.expiryDate ? <Pill tone={left !== null && left < 0 ? "bad" : left !== null && left <= 30 ? "warn" : undefined}>{left !== null && left < 0 ? "Expired" : "Expires"} {formatDate(d.expiryDate)}</Pill> : null}
            </Row>
            <Row style={{ justifyContent: "flex-end", gap: 12 }}>
              {d.current ? (busyId === d.id ? <Muted>Opening…</Muted> : <>
                <LinkButton title="View" onPress={() => void openDoc(d, "view")} />
                <LinkButton title="Download" onPress={() => void openDoc(d, "save")} />
              </>) : null}
              <LinkButton title="Edit" onPress={() => setSheet({ kind: "edit", rec: d })} />
              <LinkButton tone="bad" title="Delete" onPress={() => confirmDelete(d.title, () => run(() => api(`/documents/${d.id}`, { method: "DELETE" })), "The file and its details are removed.")} />
            </Row>
          </Card>
        );
      })}
      <FormSheet visible={sheet !== null} title={sheet?.kind === "upload" ? "Upload document" : "Edit document"} fields={fields}
        record={sheet?.kind === "edit" ? (sheet.rec as unknown as Record<string, unknown>) : null}
        note={sheet?.kind === "upload" ? `File: ${sheet.file.name}` : undefined} submitLabel={sheet?.kind === "upload" ? "Upload" : "Save"}
        onClose={() => setSheet(null)}
        onSubmit={async (body) => {
          if (!sheet) return;
          if (sheet.kind === "upload") await upload(sheet.file, body);
          else { await api(`/documents/${sheet.rec.id}`, { method: "PATCH", body }); await reload(); }
        }} />
    </Screen>
  );
}

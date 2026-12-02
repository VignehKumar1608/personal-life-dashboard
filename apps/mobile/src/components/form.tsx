import { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Switch, Text, View } from "react-native";
import { buildBody, initialValues, todayYmd, type Field, type Values } from "@/lib/forms";
import { formatDate } from "@/lib/format";
import { Button, ErrorText, Input, Muted, useTheme } from "./ui";

function Chips({ options, value, onChange }: { options: [string, string][]; value: string; onChange: (v: string) => void }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      {options.map(([v, l]) => {
        const on = v === value;
        return (
          <Pressable key={v} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => onChange(v)}
            style={{ borderRadius: 999, borderWidth: 1, borderColor: on ? t.accent : t.line, backgroundColor: on ? t.accent : "transparent", paddingHorizontal: 14, paddingVertical: 8 }}>
            <Text style={{ color: on ? t.onAccent : t.text, fontSize: 14, fontWeight: on ? "700" : "500" }}>{l}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function DateField({ label, value, onChange, optional }: { label: string; value: string; onChange: (v: string) => void; optional: boolean }) {
  const t = useTheme();
  const open = () => {
    const start = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00`) : new Date();
    DateTimePickerAndroid.open({ value: start, mode: "date", onChange: (e, d) => { if (e.type === "set" && d) onChange(todayYmd(d)); } });
  };
  return (
    <View style={{ gap: 4 }}>
      <Muted>{label}</Muted>
      <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
        <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={open}
          style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderColor: t.line, borderRadius: 14, paddingHorizontal: 12, minHeight: 44, backgroundColor: t.card }}>
          <Ionicons name="calendar-outline" size={18} color={t.muted} />
          <Text style={{ color: value ? t.text : t.muted, fontSize: 16 }}>{value ? formatDate(value) : "Pick a date"}</Text>
        </Pressable>
        {value && optional ? <Pressable accessibilityRole="button" accessibilityLabel={`Clear ${label}`} onPress={() => onChange("")} hitSlop={8}><Ionicons name="close-circle" size={22} color={t.muted} /></Pressable> : null}
      </View>
    </View>
  );
}

export function FieldInput({ field, value, onChange }: { field: Field; value: string | boolean; onChange: (v: string | boolean) => void }) {
  const t = useTheme();
  const label = field.required ? `${field.label} *` : field.label;
  const text = typeof value === "boolean" ? "" : value;
  switch (field.type) {
    case "select":
      return <View style={{ gap: 6 }}><Muted>{label}</Muted><Chips options={field.options ?? []} value={text} onChange={onChange} /></View>;
    case "date":
      return <DateField label={label} value={text} onChange={onChange} optional={!field.required} />;
    case "switch":
      return (
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <Text style={{ color: t.text, fontSize: 15, flex: 1 }}>{field.label}</Text>
          <Switch value={!!value} onValueChange={onChange} trackColor={{ true: t.accent }} />
        </View>
      );
    default: {
      const numeric = field.type === "money" || field.type === "number" || field.type === "int";
      return (
        <View style={{ gap: 2 }}>
          <Input label={label} value={text} onChangeText={onChange} placeholder={field.placeholder ?? (field.type === "money" ? "₹" : undefined)}
            keyboardType={numeric ? "decimal-pad" : field.type === "numlist" ? "numbers-and-punctuation" : "default"}
            multiline={field.type === "multiline"} style={field.type === "multiline" ? { minHeight: 80, textAlignVertical: "top" } : undefined}
            autoCapitalize={field.type === "text" || field.type === "multiline" ? "sentences" : "none"} />
          {field.hint ? <Muted style={{ fontSize: 12 }}>{field.hint}</Muted> : null}
        </View>
      );
    }
  }
}

/** Bottom-sheet style form: fields in, a validated API body out. Create and edit use the same sheet. */
export function FormSheet({ visible, title, fields, record, submitLabel = "Save", note, onClose, onSubmit }: {
  visible: boolean; title: string; fields: Field[]; record?: Record<string, unknown> | null; submitLabel?: string; note?: string;
  onClose: () => void; onSubmit: (body: Record<string, unknown>) => Promise<void>;
}) {
  const t = useTheme();
  const [values, setValues] = useState<Values>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (visible) { setValues(initialValues(fields, record)); setError(null); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, record]);
  const save = async () => {
    const built = buildBody(fields, values, record ? "edit" : "create");
    if (!built.ok) return setError(built.error);
    setBusy(true);
    try {
      await onSubmit(built.body);
      setError(null);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} transparent>
      <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.45)", justifyContent: "flex-end" }}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ maxHeight: "92%" }}>
          <View style={{ backgroundColor: t.bg, borderTopLeftRadius: 26, borderTopRightRadius: 26, paddingTop: 16, maxHeight: "100%" }}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20, paddingBottom: 8 }}>
              <Text accessibilityRole="header" style={{ color: t.text, fontSize: 20, fontWeight: "700" }}>{title}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} hitSlop={10}><Ionicons name="close" size={24} color={t.text} /></Pressable>
            </View>
            <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 8, gap: 14, paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
              {note ? <Muted>{note}</Muted> : null}
              {fields.map((f) => <FieldInput key={f.key} field={f} value={values[f.key] ?? ""} onChange={(v) => setValues((o) => ({ ...o, [f.key]: v }))} />)}
              {error ? <ErrorText>{error}</ErrorText> : null}
              {busy ? <ActivityIndicator /> : <Button title={submitLabel} onPress={save} />}
              <Button kind="plain" title="Cancel" onPress={onClose} />
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

/** Asks before deleting. */
export function confirmDelete(what: string, run: () => Promise<unknown> | void, detail = "This cannot be undone.") {
  Alert.alert(`Delete ${what}?`, detail, [
    { text: "Cancel", style: "cancel" },
    { text: "Delete", style: "destructive", onPress: () => void run() },
  ]);
}

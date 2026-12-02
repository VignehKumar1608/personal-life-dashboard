import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, useColorScheme, View, type TextInputProps, type ViewStyle } from "react-native";

export function useTheme() {
  const dark = useColorScheme() === "dark";
  return dark
    ? { bg: "#0f1115", card: "#181b21", text: "#e8eaee", muted: "#9aa1ad", line: "#2a2e36", accent: "#6c9cff", onAccent: "#0b1020", bad: "#ff8a80", badSoft: "#3a1f1d", warn: "#ffcc80", warnSoft: "#3a2d17", good: "#7bd88f" }
    : { bg: "#f5f6f8", card: "#ffffff", text: "#16181d", muted: "#5d6573", line: "#e3e6ea", accent: "#2557d6", onAccent: "#ffffff", bad: "#b3261e", badSoft: "#fde7e5", warn: "#8a5300", warnSoft: "#fbefd9", good: "#1b7a3d" };
}

export function Screen({ children, onRefresh, refreshing }: { children: React.ReactNode; onRefresh?: () => void; refreshing?: boolean }) {
  const t = useTheme();
  return (
    <ScrollView style={{ backgroundColor: t.bg }} contentContainerStyle={s.screen}
      refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} /> : undefined}>
      {children}
    </ScrollView>
  );
}

export function Card({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  const t = useTheme();
  return <View style={[s.card, { backgroundColor: t.card, borderColor: t.line }, style]}>{children}</View>;
}

export function H({ children }: { children: React.ReactNode }) {
  const t = useTheme();
  return <Text accessibilityRole="header" style={[s.h, { color: t.text }]}>{children}</Text>;
}

export function Muted({ children, style }: { children: React.ReactNode; style?: object }) {
  const t = useTheme();
  return <Text style={[{ color: t.muted, fontSize: 13 }, style]}>{children}</Text>;
}

export function Body({ children, style }: { children: React.ReactNode; style?: object }) {
  const t = useTheme();
  return <Text style={[{ color: t.text, fontSize: 16 }, style]}>{children}</Text>;
}

export function Stat({ label, value, tone }: { label: string; value: string; tone?: "bad" | "good" }) {
  const t = useTheme();
  return (
    <Card style={{ flex: 1, minWidth: "45%" }}>
      <Muted>{label}</Muted>
      <Text style={{ color: tone === "bad" ? t.bad : tone === "good" ? t.good : t.text, fontSize: 22, fontWeight: "700", marginTop: 2 }}>{value}</Text>
    </Card>
  );
}

export function Banner({ children, tone = "warn" }: { children: React.ReactNode; tone?: "warn" | "bad" }) {
  const t = useTheme();
  return (
    <View accessibilityRole="alert" style={[s.banner, { backgroundColor: tone === "bad" ? t.badSoft : t.warnSoft }]}>
      <Text style={{ color: tone === "bad" ? t.bad : t.warn, fontSize: 14 }}>{children}</Text>
    </View>
  );
}

export function Button({ title, onPress, kind = "primary", disabled }: { title: string; onPress: () => void; kind?: "primary" | "plain"; disabled?: boolean }) {
  const t = useTheme();
  const primary = kind === "primary";
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [s.button, { backgroundColor: primary ? t.accent : "transparent", borderColor: primary ? t.accent : t.line, opacity: disabled ? 0.5 : pressed ? 0.8 : 1 }]}>
      <Text style={{ color: primary ? t.onAccent : t.accent, fontWeight: "600", fontSize: 15 }}>{title}</Text>
    </Pressable>
  );
}

export function Input(props: TextInputProps & { label: string }) {
  const t = useTheme();
  const { label, style, ...rest } = props;
  return (
    <View style={{ gap: 4 }}>
      <Muted>{label}</Muted>
      <TextInput accessibilityLabel={label} placeholderTextColor={t.muted} {...rest}
        style={[{ borderWidth: 1, borderColor: t.line, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, minHeight: 44, color: t.text, backgroundColor: t.card, fontSize: 16 }, style]} />
    </View>
  );
}

export function Loading() {
  return <ActivityIndicator style={{ marginTop: 48 }} />;
}

export function ErrorText({ children }: { children: React.ReactNode }) {
  const t = useTheme();
  return <Text accessibilityRole="alert" style={{ color: t.bad, fontSize: 14 }}>{children}</Text>;
}

export function Row({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  return <View style={[{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }, style]}>{children}</View>;
}

const s = StyleSheet.create({
  screen: { padding: 16, gap: 12, paddingBottom: 48 },
  card: { borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, padding: 14, gap: 6 },
  h: { fontSize: 17, fontWeight: "700" },
  banner: { borderRadius: 10, padding: 12 },
  button: { borderRadius: 10, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 10, minHeight: 44, alignItems: "center", justifyContent: "center" },
});

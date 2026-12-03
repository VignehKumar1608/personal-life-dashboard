import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Circle, G, Text as SvgText } from "react-native-svg";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, useColorScheme, View, type TextInputProps, type ViewStyle } from "react-native";

export function useTheme() {
  const dark = useColorScheme() === "dark";
  return dark
    ? { bg: "#070a09", card: "#121815", text: "#e8eaee", muted: "#9aa1ad", line: "#262d37", accent: "#4fc08a", onAccent: "#06140d", bad: "#ff8a80", badSoft: "#3a1f1d", warn: "#ffcc80", warnSoft: "#3a2d17", good: "#7bd88f" }
    : { bg: "#e3e8e5", card: "#ffffff", text: "#16181d", muted: "#5d6573", line: "#dedcd6", accent: "#1b6a45", onAccent: "#ffffff", bad: "#b3261e", badSoft: "#fde7e5", warn: "#8a5300", warnSoft: "#fbefd9", good: "#1b7a3d" };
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
  card: { borderRadius: 22, borderWidth: StyleSheet.hairlineWidth, padding: 16, gap: 6 },
  h: { fontSize: 18, fontWeight: "700" },
  banner: { borderRadius: 16, padding: 12 },
  hero: { borderRadius: 22, padding: 16, minHeight: 112, flexBasis: "47%", flexGrow: 1, overflow: "hidden" },
  heroIc: { width: 28, height: 28, borderRadius: 9, backgroundColor: "rgba(255,255,255,0.22)", alignItems: "center", justifyContent: "center" },
  deco1: { position: "absolute", right: -18, bottom: -26, width: 90, height: 90, borderRadius: 45, backgroundColor: "rgba(255,255,255,0.16)" },
  deco2: { position: "absolute", right: 40, bottom: -40, width: 70, height: 70, borderRadius: 35, backgroundColor: "rgba(255,255,255,0.12)" },
  button: { borderRadius: 999, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 10, minHeight: 44, alignItems: "center", justifyContent: "center" },
});

export type IconName = React.ComponentProps<typeof Ionicons>["name"];
export type Tone = "hot" | "cool" | "teal" | "gold" | "bad";
const GRAD: Record<Tone, [string, string]> = { hot: ["#1b6a45", "#0f4a2e"], cool: ["#2f8f63", "#1b6a45"], teal: ["#3da174", "#2f8f63"], gold: ["#c98a1a", "#a8690d"], bad: ["#c8352c", "#e5646a"] };
const SOFT: Record<Tone, [string, string]> = { hot: ["#ffe4dc", "#e2552f"], cool: ["#e2f1e9", "#1b6a45"], teal: ["#d9f1e8", "#12875f"], gold: ["#fdecc8", "#b3740a"], bad: ["#fde7e5", "#b3261e"] };

/** Coloured gradient stat card with an icon, like a headline tile. */
export function Hero({ tone, icon, label, value, sub }: { tone: Tone; icon: IconName; label: string; value: string; sub?: string }) {
  return (
    <LinearGradient colors={GRAD[tone]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.hero}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
        <Text style={{ color: "#fff", opacity: 0.92, fontSize: 13, flex: 1 }}>{label}</Text>
        <View style={s.heroIc}><Ionicons name={icon} size={16} color="#fff" /></View>
      </View>
      <Text style={{ color: "#fff", fontSize: 26, fontWeight: "700", marginTop: 6 }} adjustsFontSizeToFit numberOfLines={1}>{value}</Text>
      {sub ? <Text style={{ color: "#fff", opacity: 0.9, fontSize: 12 }} numberOfLines={2}>{sub}</Text> : null}
      <View pointerEvents="none" style={s.deco1} /><View pointerEvents="none" style={s.deco2} />
    </LinearGradient>
  );
}

/** Round icon chip used at the start of list rows and card headers. */
export function IconChip({ name, tone = "cool", size = 36 }: { name: IconName; tone?: Tone; size?: number }) {
  const [bg, fg] = SOFT[tone];
  return <View style={{ width: size, height: size, borderRadius: size / 3, backgroundColor: bg, alignItems: "center", justifyContent: "center" }}><Ionicons name={name} size={size * 0.5} color={fg} /></View>;
}

/** Card title with an icon chip. */
export function CardTitle({ icon, tone, children }: { icon: IconName; tone?: Tone; children: React.ReactNode }) {
  return <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 6 }}><IconChip name={icon} tone={tone} /><H>{children}</H></View>;
}

export const PALETTE = ["#1b6a45", "#2f8f63", "#7cc7a0", "#f5b942", "#ff8a5c", "#8892a6", "#4aa3c9"];

export function Donut({ slices, centre, caption }: { slices: { label: string; value: number }[]; centre: string; caption: string }) {
  const t = useTheme();
  const total = slices.reduce((a, x) => a + x.value, 0);
  const R = 54, C = 2 * Math.PI * R;
  let offset = 0;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
      <Svg width={140} height={140} viewBox="0 0 140 140" accessibilityLabel={`${caption}: ${centre}`}>
        <Circle cx={70} cy={70} r={R} fill="none" stroke={t.line} strokeWidth={16} />
        <G rotation={-90} origin="70, 70">
          {total > 0 && slices.map((x, i) => {
            const len = (x.value / total) * C;
            const dash = Math.max(0, len - 2);
            const el = <Circle key={x.label} cx={70} cy={70} r={R} fill="none" stroke={PALETTE[i % PALETTE.length]} strokeWidth={16} strokeDasharray={`${dash} ${C - dash}`} strokeDashoffset={-offset} strokeLinecap="round" />;
            offset += len;
            return el;
          })}
        </G>
        <SvgText x={70} y={67} fill={t.text} fontSize={15} fontWeight="bold" textAnchor="middle">{centre}</SvgText>
        <SvgText x={70} y={84} fill={t.muted} fontSize={9} textAnchor="middle">{caption}</SvgText>
      </Svg>
      <View style={{ flex: 1, gap: 8 }}>
        {slices.map((x, i) => (
          <View key={x.label} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: PALETTE[i % PALETTE.length] }} />
            <Text style={{ color: t.text, flex: 1, fontSize: 13 }} numberOfLines={1}>{x.label}</Text>
            <Text style={{ color: t.text, fontWeight: "600", fontSize: 13 }}>{total ? Math.round((x.value / total) * 100) : 0}%</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/** Rounded bars; the tallest positive one is highlighted, negatives are red. */
export function BarsMini({ items }: { items: { label: string; value: number }[] }) {
  const t = useTheme();
  if (!items.length) return null;
  const max = Math.max(1, ...items.map((i) => Math.abs(i.value)));
  const top = items.reduce((a, b) => (b.value > a.value ? b : a));
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-end", height: 140, gap: 4 }} accessibilityLabel="Monthly surplus by month">
      {items.map((i) => (
        <View key={i.label} style={{ flex: 1, height: "100%", alignItems: "center", justifyContent: "flex-end", gap: 6 }}>
          <View style={{ width: "70%", maxWidth: 18, height: `${Math.max(6, (Math.abs(i.value) / max) * 80)}%`, borderRadius: 999, backgroundColor: i.value < 0 ? t.line : i === top ? t.accent : "#7cc7a0" }} />
          <Text style={{ color: t.muted, fontSize: 9 }}>{i.label}</Text>
        </View>
      ))}
    </View>
  );
}

export function Ring({ pct, size = 44 }: { pct: number; size?: number }) {
  const t = useTheme();
  const R = 16, C = 2 * Math.PI * R, p = Math.max(0, Math.min(100, pct));
  return (
    <Svg width={size} height={size} viewBox="0 0 40 40" accessibilityLabel={`${p}%`}>
      <Circle cx={20} cy={20} r={R} fill="none" stroke={t.line} strokeWidth={5} />
      <G rotation={-90} origin="20, 20"><Circle cx={20} cy={20} r={R} fill="none" stroke={t.accent} strokeWidth={5} strokeLinecap="round" strokeDasharray={`${(p / 100) * C} ${C}`} /></G>
      <SvgText x={20} y={24} fill={t.text} fontSize={10} fontWeight="bold" textAnchor="middle">{Math.round(p)}</SvgText>
    </Svg>
  );
}

export function Pill({ children, tone }: { children: React.ReactNode; tone?: "bad" | "warn" | "good" }) {
  const t = useTheme();
  const bg = tone === "bad" ? t.badSoft : tone === "warn" ? t.warnSoft : tone === "good" ? "#e0f1e7" : t.line;
  const fg = tone === "bad" ? t.bad : tone === "warn" ? t.warn : tone === "good" ? "#1b7a4b" : t.muted;
  return <View style={{ backgroundColor: bg, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 2, alignSelf: "flex-start" }}><Text style={{ color: fg, fontSize: 12, fontWeight: "600" }}>{children}</Text></View>;
}

/** Small text action ("Edit", "Delete") for a card's footer. */
export function LinkButton({ title, onPress, tone }: { title: string; onPress: () => void; tone?: "bad" }) {
  const t = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={onPress} hitSlop={8} style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1, paddingVertical: 6, paddingHorizontal: 4 })}>
      <Text style={{ color: tone === "bad" ? t.bad : t.accent, fontWeight: "600", fontSize: 14 }}>{title}</Text>
    </Pressable>
  );
}

/** Page header with an optional primary action, like the web pages. */
export function PageHead({ title, subtitle, action }: { title: string; subtitle?: string; action?: { label: string; onPress: () => void } }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: 12 }}>
      <View style={{ flex: 1 }}>
        <Text accessibilityRole="header" style={{ color: t.text, fontSize: 26, fontWeight: "700", letterSpacing: -0.4 }}>{title}</Text>
        {subtitle ? <Muted>{subtitle}</Muted> : null}
      </View>
      {action ? <Pressable accessibilityRole="button" accessibilityLabel={action.label} onPress={action.onPress} style={({ pressed }) => ({ backgroundColor: t.accent, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 10, flexDirection: "row", alignItems: "center", gap: 6, opacity: pressed ? 0.85 : 1 })}>
        <Ionicons name="add" size={18} color={t.onAccent} /><Text style={{ color: t.onAccent, fontWeight: "700" }}>{action.label}</Text>
      </Pressable> : null}
    </View>
  );
}

/** Label and value on one line, for detail cards. */
export function KV({ label, value }: { label: string; value: React.ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12, paddingVertical: 4 }}>
      <Text style={{ color: t.muted, fontSize: 14 }}>{label}</Text>
      <Text style={{ color: t.text, fontSize: 14, fontWeight: "600", flexShrink: 1, textAlign: "right" }}>{value}</Text>
    </View>
  );
}

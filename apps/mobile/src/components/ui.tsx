import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useState } from "react";
import Svg, { Circle, G, Line, Path, Rect, Defs, LinearGradient as SvgGradient, Stop, Text as SvgText } from "react-native-svg";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, useColorScheme, View, type LayoutChangeEvent, type TextInputProps, type TextProps, type ViewStyle } from "react-native";

/** Same palette as the web app: greens on a soft grey-green page, white cards, and a near-black green ink for buttons and the tab bar. */
export function useTheme() {
  const dark = useColorScheme() === "dark";
  return dark
    ? {
        bg: "#070a09", card: "#121815", text: "#e6efe9", muted: "#92a199", line: "#232c27", accent: "#4fc08a", onAccent: "#06201a",
        ink: "#4fc08a", onInk: "#06201a", bar: "#0c110e", bad: "#ff8a80", badSoft: "#321a19", warn: "#f0b458", warnSoft: "#2e2414", good: "#4cc38a",
        coral: "#3da174", mustard: "#f0b458", lavender: "#2c7a58", peach: "#1a221e", teal: "#2c7a58", soft: "#1a221e",
      }
    : {
        bg: "#dfe4e1", card: "#ffffff", text: "#13201a", muted: "#6a7770", line: "#e3e8e5", accent: "#1b6a45", onAccent: "#ffffff",
        ink: "#13201a", onInk: "#ffffff", bar: "#13201a", bad: "#c4423a", badSoft: "#fde8e6", warn: "#8f5600", warnSoft: "#fdecc8", good: "#1b7a4b",
        coral: "#1b6a45", mustard: "#f0b458", lavender: "#c9e6d6", peach: "#e2f1e9", teal: "#2f8f63", soft: "#f1f4f2",
      };
}

/** Rounded Nunito, picked by weight because custom fonts ignore fontWeight on Android. */
export function fam(weight?: string | number): string {
  const w = weight === "bold" ? 700 : Number(weight ?? 400);
  return w >= 800 ? "Nunito_800ExtraBold" : w >= 700 ? "Nunito_700Bold" : w >= 600 ? "Nunito_600SemiBold" : "Nunito_400Regular";
}

/** Text that applies the rounded font for whatever weight its style asks for. */
export function T({ style, ...props }: TextProps) {
  const flat = StyleSheet.flatten(style) as { fontWeight?: string | number } | undefined;
  return <Text {...props} style={[style, { fontFamily: fam(flat?.fontWeight) }]} />;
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
  return <View style={[s.card, { backgroundColor: t.card }, style]}>{children}</View>;
}

export function H({ children }: { children: React.ReactNode }) {
  const t = useTheme();
  return <T accessibilityRole="header" style={[s.h, { color: t.text }]}>{children}</T>;
}

export function Muted({ children, style }: { children: React.ReactNode; style?: object }) {
  const t = useTheme();
  return <T style={[{ color: t.muted, fontSize: 13 }, style]}>{children}</T>;
}

export function Body({ children, style }: { children: React.ReactNode; style?: object }) {
  const t = useTheme();
  return <T style={[{ color: t.text, fontSize: 16 }, style]}>{children}</T>;
}

export function Stat({ label, value, tone }: { label: string; value: string; tone?: "bad" | "good" }) {
  const t = useTheme();
  return (
    <Card style={{ flex: 1, minWidth: "45%" }}>
      <Muted>{label}</Muted>
      <T style={{ color: tone === "bad" ? t.bad : tone === "good" ? t.good : t.text, fontSize: 26, fontWeight: "800", marginTop: 2 }}>{value}</T>
    </Card>
  );
}

export function Banner({ children, tone = "warn" }: { children: React.ReactNode; tone?: "warn" | "bad" }) {
  const t = useTheme();
  return (
    <View accessibilityRole="alert" style={[s.banner, { backgroundColor: tone === "bad" ? t.badSoft : t.warnSoft }]}>
      <T style={{ color: tone === "bad" ? t.bad : t.warn, fontSize: 14, fontWeight: "600" }}>{children}</T>
    </View>
  );
}

export function Button({ title, onPress, kind = "primary", disabled }: { title: string; onPress: () => void; kind?: "primary" | "plain"; disabled?: boolean }) {
  const t = useTheme();
  const primary = kind === "primary";
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [s.button, { backgroundColor: primary ? t.ink : "transparent", borderColor: primary ? t.ink : t.line, opacity: disabled ? 0.5 : pressed ? 0.85 : 1 }]}>
      <T style={{ color: primary ? t.onInk : t.accent, fontWeight: "800", fontSize: 15 }}>{title}</T>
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
        style={[{ borderWidth: 1.5, borderColor: t.line, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10, minHeight: 48, color: t.text, backgroundColor: t.card, fontSize: 16, fontFamily: fam(600) }, style]} />
    </View>
  );
}

export function Loading() {
  return <ActivityIndicator style={{ marginTop: 48 }} />;
}

export function ErrorText({ children }: { children: React.ReactNode }) {
  const t = useTheme();
  return <T accessibilityRole="alert" style={{ color: t.bad, fontSize: 14, fontWeight: "600" }}>{children}</T>;
}

export function Row({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  return <View style={[{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }, style]}>{children}</View>;
}

const s = StyleSheet.create({
  // Extra bottom padding keeps the last card clear of the floating tab bar.
  screen: { padding: 18, gap: 14, paddingBottom: 120 },
  card: { borderRadius: 26, padding: 18, gap: 6, borderWidth: 1, borderColor: "#e3e8e5", shadowColor: "#13201a", shadowOpacity: 0.05, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 1 },
  h: { fontSize: 20, fontWeight: "700" },
  banner: { borderRadius: 20, padding: 14 },
  hero: { borderRadius: 26, padding: 18, minHeight: 126, flexBasis: "47%", flexGrow: 1, overflow: "hidden" },
  heroIc: { width: 32, height: 32, borderRadius: 16, backgroundColor: "rgba(255,255,255,0.26)", alignItems: "center", justifyContent: "center" },
  deco1: { position: "absolute", right: -26, top: -30, width: 100, height: 100, borderRadius: 50, backgroundColor: "rgba(255,255,255,0.16)" },
  deco2: { position: "absolute", left: -30, bottom: -46, width: 110, height: 110, borderRadius: 55, backgroundColor: "rgba(255,255,255,0.12)" },
  button: { borderRadius: 999, borderWidth: 1.5, paddingHorizontal: 18, paddingVertical: 10, minHeight: 48, alignItems: "center", justifyContent: "center" },
});

export type IconName = React.ComponentProps<typeof Ionicons>["name"];
export type Tone = "hot" | "cool" | "teal" | "gold" | "bad";
const GRAD: Record<Tone, [string, string]> = { hot: ["#2f8f63", "#0f4a2e"], cool: ["#4fa97f", "#1b6a45"], teal: ["#5db38a", "#2f8f63"], gold: ["#f9c456", "#f0a322"], bad: ["#e0605a", "#b8372f"] };
const ON_GRAD: Record<Tone, string> = { hot: "#ffffff", cool: "#ffffff", teal: "#ffffff", gold: "#2b2008", bad: "#ffffff" };
const SOFT: Record<Tone, [string, string]> = { hot: ["#e2f1e9", "#1b6a45"], cool: ["#e8f1ec", "#2f6f55"], teal: ["#d9f1e8", "#12875f"], gold: ["#fdecc8", "#b3740a"], bad: ["#fde8e6", "#c4423a"] };

/** Big coloured stat card: soft round shapes, an icon in a circle and a heavy numeral. */
export function Hero({ tone, icon, label, value, sub }: { tone: Tone; icon: IconName; label: string; value: string; sub?: string }) {
  const fg = ON_GRAD[tone];
  return (
    <LinearGradient colors={GRAD[tone]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.hero}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
        <T style={{ color: fg, opacity: 0.9, fontSize: 13, fontWeight: "700", flex: 1 }}>{label}</T>
        <View style={s.heroIc}><Ionicons name={icon} size={17} color={fg} /></View>
      </View>
      <T style={{ color: fg, fontSize: 32, fontWeight: "800", marginTop: 8, letterSpacing: -0.5 }} adjustsFontSizeToFit numberOfLines={1}>{value}</T>
      {sub ? <T style={{ color: fg, opacity: 0.88, fontSize: 12, fontWeight: "600" }} numberOfLines={2}>{sub}</T> : null}
      <View pointerEvents="none" style={s.deco1} /><View pointerEvents="none" style={s.deco2} />
    </LinearGradient>
  );
}

/** Round icon chip used at the start of list rows and card headers. */
export function IconChip({ name, tone = "cool", size = 38 }: { name: IconName; tone?: Tone; size?: number }) {
  const [bg, fg] = SOFT[tone];
  return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: "center", justifyContent: "center" }}><Ionicons name={name} size={size * 0.5} color={fg} /></View>;
}

/** Card title with an icon chip. */
export function CardTitle({ icon, tone, children }: { icon: IconName; tone?: Tone; children: React.ReactNode }) {
  return <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 6 }}><IconChip name={icon} tone={tone} /><H>{children}</H></View>;
}

export const PALETTE = ["#1b6a45", "#7cc7a0", "#f0b458", "#2f8f63", "#a8d8bf", "#92a199", "#e0605a"];

export function Donut({ slices, centre, caption }: { slices: { label: string; value: number }[]; centre: string; caption: string }) {
  const t = useTheme();
  const total = slices.reduce((a, x) => a + x.value, 0);
  const R = 54, C = 2 * Math.PI * R;
  let offset = 0;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
      <Svg width={140} height={140} viewBox="0 0 140 140" accessibilityLabel={`${caption}: ${centre}`}>
        <Circle cx={70} cy={70} r={R} fill="none" stroke={t.line} strokeWidth={18} />
        <G rotation={-90} origin="70, 70">
          {total > 0 && slices.map((x, i) => {
            const len = (x.value / total) * C;
            const dash = Math.max(0, len - 3);
            const el = <Circle key={x.label} cx={70} cy={70} r={R} fill="none" stroke={PALETTE[i % PALETTE.length]} strokeWidth={18} strokeDasharray={`${dash} ${C - dash}`} strokeDashoffset={-offset} strokeLinecap="round" />;
            offset += len;
            return el;
          })}
        </G>
        <SvgText x={70} y={68} fill={t.text} fontSize={16} fontWeight="bold" fontFamily={fam(800)} textAnchor="middle">{centre}</SvgText>
        <SvgText x={70} y={85} fill={t.muted} fontSize={9} fontFamily={fam(600)} textAnchor="middle">{caption}</SvgText>
      </Svg>
      <View style={{ flex: 1, gap: 8 }}>
        {slices.map((x, i) => (
          <View key={x.label} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: PALETTE[i % PALETTE.length] }} />
            <T style={{ color: t.text, flex: 1, fontSize: 13, fontWeight: "600" }} numberOfLines={1}>{x.label}</T>
            <T style={{ color: t.text, fontWeight: "800", fontSize: 13 }}>{total ? Math.round((x.value / total) * 100) : 0}%</T>
          </View>
        ))}
      </View>
    </View>
  );
}

/** Tall pill bars on a peach track; the highest one is dark with its value in a bubble above it. */
export function BarsMini({ items, format }: { items: { label: string; value: number }[]; format?: (v: number) => string }) {
  const t = useTheme();
  if (!items.length) return null;
  const max = Math.max(1, ...items.map((i) => Math.abs(i.value)));
  const top = items.reduce((a, b) => (b.value > a.value ? b : a));
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-end", height: 168, gap: 6 }} accessibilityLabel="Monthly surplus by month">
      {items.map((i) => {
        const on = i === top;
        const h = Math.max(8, (Math.abs(i.value) / max) * 100);
        return (
          <View key={i.label} style={{ flex: 1, height: "100%", alignItems: "center", justifyContent: "flex-end", gap: 6 }}>
            {on && format ? <View style={{ backgroundColor: t.bar, borderRadius: 999, paddingHorizontal: 7, paddingVertical: 2 }}><T style={{ color: "#fff", fontSize: 9, fontWeight: "800" }}>{format(i.value)}</T></View> : null}
            <View style={{ width: "100%", maxWidth: 24, height: `${h * 0.72}%`, borderRadius: 999, backgroundColor: i.value < 0 ? t.badSoft : on ? t.coral : t.peach, borderWidth: on ? 0 : 0 }} />
            <T style={{ color: t.muted, fontSize: 10, fontWeight: "700" }}>{i.label}</T>
          </View>
        );
      })}
    </View>
  );
}

export function Ring({ pct, size = 48 }: { pct: number; size?: number }) {
  const t = useTheme();
  const R = 16, C = 2 * Math.PI * R, p = Math.max(0, Math.min(100, pct));
  return (
    <Svg width={size} height={size} viewBox="0 0 40 40" accessibilityLabel={`${p}%`}>
      <Circle cx={20} cy={20} r={R} fill="none" stroke={t.line} strokeWidth={5.5} />
      <G rotation={-90} origin="20, 20"><Circle cx={20} cy={20} r={R} fill="none" stroke={t.coral} strokeWidth={5.5} strokeLinecap="round" strokeDasharray={`${(p / 100) * C} ${C}`} /></G>
      <SvgText x={20} y={24} fill={t.text} fontSize={10} fontWeight="bold" fontFamily={fam(800)} textAnchor="middle">{Math.round(p)}</SvgText>
    </Svg>
  );
}

export function Pill({ children, tone }: { children: React.ReactNode; tone?: "bad" | "warn" | "good" }) {
  const t = useTheme();
  const bg = tone === "bad" ? t.badSoft : tone === "warn" ? t.warnSoft : tone === "good" ? "#dcf3e8" : t.soft;
  const fg = tone === "bad" ? t.bad : tone === "warn" ? t.warn : tone === "good" ? t.good : t.muted;
  return <View style={{ backgroundColor: bg, borderRadius: 999, paddingHorizontal: 11, paddingVertical: 3, alignSelf: "flex-start" }}><T style={{ color: fg, fontSize: 12, fontWeight: "700" }}>{children}</T></View>;
}

/** Small text action ("Edit", "Delete") for a card's footer. */
export function LinkButton({ title, onPress, tone }: { title: string; onPress: () => void; tone?: "bad" }) {
  const t = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={onPress} hitSlop={8} style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1, paddingVertical: 6, paddingHorizontal: 4 })}>
      <T style={{ color: tone === "bad" ? t.bad : t.accent, fontWeight: "800", fontSize: 14 }}>{title}</T>
    </Pressable>
  );
}

/** Page header with an optional primary action, like the web pages. */
export function PageHead({ title, subtitle, action }: { title: string; subtitle?: string; action?: { label: string; onPress: () => void } }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: 12 }}>
      <View style={{ flex: 1 }}>
        <T accessibilityRole="header" style={{ color: t.text, fontSize: 30, fontWeight: "800", letterSpacing: -0.6 }}>{title}</T>
        {subtitle ? <Muted>{subtitle}</Muted> : null}
      </View>
      {action ? <Pressable accessibilityRole="button" accessibilityLabel={action.label} onPress={action.onPress} style={({ pressed }) => ({ backgroundColor: t.ink, borderRadius: 999, paddingHorizontal: 18, paddingVertical: 11, flexDirection: "row", alignItems: "center", gap: 6, opacity: pressed ? 0.85 : 1 })}>
        <Ionicons name="add" size={18} color={t.onInk} /><T style={{ color: t.onInk, fontWeight: "800" }}>{action.label}</T>
      </Pressable> : null}
    </View>
  );
}

/** Label and value on one line, for detail cards. */
export function KV({ label, value }: { label: string; value: React.ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12, paddingVertical: 4 }}>
      <T style={{ color: t.muted, fontSize: 14, fontWeight: "600" }}>{label}</T>
      <T style={{ color: t.text, fontSize: 14, fontWeight: "800", flexShrink: 1, textAlign: "right" }}>{value}</T>
    </View>
  );
}

/** Greeting row: avatar initial, "Hi, name" and today's date, on the coloured header card. */
export function Greeting({ name, date, onDark }: { name: string; date: string; onDark?: boolean }) {
  const t = useTheme();
  const fg = onDark ? "#fff" : t.text;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
      <View style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: "#7cc7a0", alignItems: "center", justifyContent: "center", borderWidth: 3, borderColor: "rgba(255,255,255,0.7)" }}>
        <T style={{ color: "#0f2a1c", fontWeight: "800", fontSize: 18 }}>{(name.trim()[0] ?? "H").toUpperCase()}</T>
      </View>
      <View style={{ flex: 1 }}>
        <T style={{ color: fg, fontSize: 20, fontWeight: "800" }}>Hi, {name}</T>
        <T style={{ color: fg, opacity: 0.8, fontSize: 12, fontWeight: "600" }}>{date}</T>
      </View>
    </View>
  );
}

/** Pill toggle, like Weekly / Month in the reference. */
export function Segmented({ options, value, onChange, onDark }: { options: [string, string][]; value: string; onChange: (v: string) => void; onDark?: boolean }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", backgroundColor: onDark ? "rgba(255,255,255,0.22)" : t.soft, borderRadius: 999, padding: 4, alignSelf: "flex-start" }}>
      {options.map(([v, l]) => {
        const on = v === value;
        return (
          <Pressable key={v} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => onChange(v)}
            style={{ paddingHorizontal: 16, paddingVertical: 7, borderRadius: 999, backgroundColor: on ? (onDark ? "#fff" : t.ink) : "transparent" }}>
            <T style={{ color: on ? (onDark ? "#1c1b24" : t.onInk) : onDark ? "#fff" : t.muted, fontWeight: "800", fontSize: 13 }}>{l}</T>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Ranked pill row (the leaderboard look): rank badge, name and a round percent badge. */
export function RankRow({ rank, label, value, pct, color }: { rank: number; label: string; value: string; pct: number; color: string }) {
  const light = color === "#ffffff" || color === "#fffdf6";
  const fg = color === "#f6b73c" || light ? "#1d1a2b" : "#ffffff";
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: color, borderRadius: 999, paddingVertical: 8, paddingLeft: 8, paddingRight: 8 }}>
      <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: "rgba(255,255,255,0.45)", alignItems: "center", justifyContent: "center" }}>
        <Ionicons name={rank === 1 ? "trophy" : "ribbon"} size={16} color={light ? "#1d1a2b" : fg} />
      </View>
      <View style={{ flex: 1 }}>
        <T style={{ color: fg, fontWeight: "800", fontSize: 15 }} numberOfLines={1}>#{rank} {label}</T>
        <T style={{ color: fg, opacity: 0.8, fontSize: 12, fontWeight: "600" }}>{value}</T>
      </View>
      <View style={{ backgroundColor: "#fffdf6", borderRadius: 999, minWidth: 48, paddingHorizontal: 10, paddingVertical: 6, alignItems: "center" }}>
        <T style={{ color: "#1d1a2b", fontWeight: "800", fontSize: 13 }}>{Math.round(pct)}%</T>
      </View>
    </View>
  );
}

/** Smooth line with a soft fill. Tap to move the dark tooltip bubble to the nearest point; it starts on the highest. */
export function LineChart({ points, format }: { points: { label: string; value: number }[]; format: (v: number) => string }) {
  const t = useTheme();
  const [w, setW] = useState(0);
  const [sel, setSel] = useState<number | null>(null);
  if (points.length < 2) return null;
  const H = 190, padX = 14, padTop = 44, padBottom = 28;
  const vals = points.map((p) => p.value);
  const lo = Math.min(...vals), hi = Math.max(...vals);
  const span = hi - lo || 1;
  const x = (i: number) => padX + (i * (w - padX * 2)) / (points.length - 1);
  const y = (v: number) => padTop + (1 - (v - lo) / span) * (H - padTop - padBottom);
  const xy = points.map((p, i) => [x(i), y(p.value)] as const);
  // Catmull-Rom to cubic bezier gives a smooth curve through every point.
  let d = `M ${xy[0]![0]} ${xy[0]![1]}`;
  for (let i = 0; i < xy.length - 1; i++) {
    const p0 = xy[i - 1] ?? xy[i]!, p1 = xy[i]!, p2 = xy[i + 1]!, p3 = xy[i + 2] ?? p2;
    d += ` C ${p1[0] + (p2[0] - p0[0]) / 6} ${p1[1] + (p2[1] - p0[1]) / 6}, ${p2[0] - (p3[0] - p1[0]) / 6} ${p2[1] - (p3[1] - p1[1]) / 6}, ${p2[0]} ${p2[1]}`;
  }
  const top = vals.indexOf(hi);
  const at = sel ?? top;
  const [px, py] = xy[at]!;
  const label = format(points[at]!.value);
  const bw = Math.max(54, label.length * 8 + 18);
  const onLayout = (e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width);
  const pick = (locationX: number) => {
    let best = 0;
    xy.forEach((p, i) => { if (Math.abs(p[0] - locationX) < Math.abs(xy[best]![0] - locationX)) best = i; });
    setSel(best);
  };
  return (
    <Pressable onLayout={onLayout} onPress={(e) => pick(e.nativeEvent.locationX)} accessibilityLabel={`Line chart. ${points[at]!.label}: ${label}`} style={{ height: H }}>
      {w > 0 && (
        <Svg width={w} height={H}>
          <Defs>
            <SvgGradient id="fill" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={t.coral} stopOpacity={0.28} />
              <Stop offset="1" stopColor={t.coral} stopOpacity={0} />
            </SvgGradient>
          </Defs>
          <Path d={`${d} L ${xy[xy.length - 1]![0]} ${H - padBottom} L ${xy[0]![0]} ${H - padBottom} Z`} fill="url(#fill)" />
          <Path d={d} fill="none" stroke={t.coral} strokeWidth={3} strokeLinecap="round" />
          <Line x1={px} x2={px} y1={py} y2={H - padBottom} stroke={t.muted} strokeWidth={1} strokeDasharray="3 4" />
          <Circle cx={px} cy={py} r={7} fill="#fff" stroke={t.bar} strokeWidth={3} />
          <G>
            <Rect x={Math.min(Math.max(px - bw / 2, 2), w - bw - 2)} y={py - 38} width={bw} height={28} rx={14} fill={t.bar} />
            <SvgText x={Math.min(Math.max(px - bw / 2, 2), w - bw - 2) + bw / 2} y={py - 19} fill="#fff" fontSize={12} fontWeight="bold" fontFamily={fam(800)} textAnchor="middle">{label}</SvgText>
          </G>
          {points.map((p, i) => (i % Math.ceil(points.length / 6) === 0 || i === points.length - 1) ? (
            <SvgText key={p.label + i} x={xy[i]![0]} y={H - 6} fill={i === at ? t.text : t.muted} fontSize={10} fontWeight="bold" fontFamily={fam(700)} textAnchor="middle">{p.label}</SvgText>
          ) : null)}
        </Svg>
      )}
    </Pressable>
  );
}

/** The reference's top row: "Good morning, Name!" with a bell and the avatar on the right. */
export function TopBar({ name, onBell }: { name: string; onBell?: () => void }) {
  const t = useTheme();
  const h = new Date().getHours();
  const hello = h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
  return (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
      <T accessibilityRole="header" style={{ color: t.text, fontSize: 26, fontWeight: "700", flex: 1, lineHeight: 32 }}>{hello},{"\n"}{name}!</T>
      <Pressable accessibilityRole="button" accessibilityLabel="Reminders" onPress={onBell} style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: t.card, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: t.line }}>
        <Ionicons name="notifications-outline" size={21} color={t.text} />
      </Pressable>
      <View style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: "#7cc7a0", alignItems: "center", justifyContent: "center" }}>
        <T style={{ color: "#0f2a1c", fontWeight: "800", fontSize: 18 }}>{(name.trim()[0] ?? "V").toUpperCase()}</T>
      </View>
    </View>
  );
}

/** Full-width dark pill with a plus, like "Create new task" in the reference. */
export function AddPill({ title, onPress }: { title: string; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={onPress}
      style={({ pressed }) => ({ backgroundColor: t.ink, borderRadius: 999, minHeight: 56, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, opacity: pressed ? 0.88 : 1 })}>
      <Ionicons name="add" size={20} color={t.onInk} /><T style={{ color: t.onInk, fontWeight: "700", fontSize: 16 }}>{title}</T>
    </Pressable>
  );
}

/** Section title with a "See all" link, like "Tasks overview" in the reference. */
export function SectionHead({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", paddingHorizontal: 2 }}>
      <T accessibilityRole="header" style={{ color: t.text, fontSize: 22, fontWeight: "700" }}>{title}</T>
      {action ? <Pressable onPress={onAction} hitSlop={8}><T style={{ color: t.accent, fontWeight: "700", fontSize: 14, textDecorationLine: "underline" }}>{action}</T></Pressable> : null}
    </View>
  );
}

/** Small square tile with an arrow chip, a big number and a label: the reference's "Unfulfilled / Team tasks". */
export function Tile({ label, value, sub, tint, onPress }: { label: string; value: string; sub?: string; tint?: "mint" | "white"; onPress?: () => void }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? "button" : undefined}
      style={{ flex: 1, minHeight: 124, borderRadius: 24, padding: 14, justifyContent: "space-between", backgroundColor: tint === "mint" ? t.lavender : t.card, borderWidth: 1, borderColor: t.line }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 6 }}>
        <T style={{ color: t.muted, fontSize: 13, fontWeight: "600", flex: 1 }} numberOfLines={2}>{label}</T>
        <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: "#7cc7a0", alignItems: "center", justifyContent: "center" }}><Ionicons name="arrow-up-outline" size={14} color="#0f2a1c" style={{ transform: [{ rotate: "45deg" }] }} /></View>
      </View>
      <View>
        <T style={{ color: t.text, fontSize: 26, fontWeight: "700" }} adjustsFontSizeToFit numberOfLines={1}>{value}</T>
        {sub ? <T style={{ color: t.muted, fontSize: 12, fontWeight: "600" }}>{sub}</T> : null}
      </View>
    </Pressable>
  );
}

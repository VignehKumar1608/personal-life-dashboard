import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { Pressable, View } from "react-native";
import { Muted, PageHead, Screen, T, useTheme, type IconName } from "@/components/ui";
import { MENU } from "@/lib/menu";

/** Menu groups as grids of pastel tiles. Tiles rotate through the palette within each group. */
export default function More() {
  const router = useRouter();
  const t = useTheme();
  const fills = [t.lavender, t.peach, t.mustard, "#7cc7a0", t.coral];
  return (
    <Screen>
      <PageHead title="More" subtitle="Everything else, by group" />
      {MENU.map((g) => (
        <View key={g.title} style={{ gap: 10 }}>
          <T style={{ color: t.text, fontSize: 18, fontWeight: "800", paddingHorizontal: 4 }}>{g.title}</T>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
            {g.items.map((i, n) => {
              const bg = fills[n % fills.length]!;
              const ink = bg === t.coral ? "#ffffff" : "#1d1a2b";
              return (
                <Pressable key={i.title} accessibilityRole="button" accessibilityLabel={i.title} onPress={() => router.push(i.href)}
                  style={({ pressed }) => ({ flexBasis: "47%", flexGrow: 1, minHeight: 130, backgroundColor: bg, borderRadius: 30, padding: 16, justifyContent: "space-between", opacity: pressed ? 0.85 : 1, overflow: "hidden" })}>
                  <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: "rgba(255,255,255,0.5)", alignItems: "center", justifyContent: "center" }}>
                    <Ionicons name={i.icon as IconName} size={22} color={ink} />
                  </View>
                  <View>
                    <T style={{ color: ink, fontSize: 17, fontWeight: "800" }} numberOfLines={2}>{i.title}</T>
                    <T style={{ color: ink, opacity: 0.72, fontSize: 11, fontWeight: "600" }} numberOfLines={2}>{i.note}</T>
                  </View>
                  <View pointerEvents="none" style={{ position: "absolute", right: -22, top: -22, width: 80, height: 80, borderRadius: 40, backgroundColor: "rgba(255,255,255,0.2)" }} />
                </Pressable>
              );
            })}
          </View>
        </View>
      ))}
      <Muted>Add, edit and delete work inside each module.</Muted>
    </Screen>
  );
}

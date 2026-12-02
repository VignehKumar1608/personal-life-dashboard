import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { Body, Card, IconChip, Muted, Screen, useTheme, type IconName } from "@/components/ui";
import { MENU } from "@/lib/menu";

export default function More() {
  const router = useRouter();
  const t = useTheme();
  return (
    <Screen>
      {MENU.map((g) => (
        <View key={g.title} style={{ gap: 8 }}>
          <Text style={{ color: t.muted, fontSize: 12, fontWeight: "700", letterSpacing: 1, textTransform: "uppercase", paddingHorizontal: 4 }}>{g.title}</Text>
          <Card style={{ padding: 6, gap: 0 }}>
            {g.items.map((i, n) => (
              <Pressable key={i.title} accessibilityRole="button" accessibilityLabel={i.title} onPress={() => router.push(i.href)}
                style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, padding: 10, borderRadius: 16, backgroundColor: pressed ? t.line : "transparent", borderTopWidth: n ? 1 : 0, borderTopColor: t.line })}>
                <IconChip name={i.icon as IconName} tone={i.tone} />
                <View style={{ flex: 1 }}><Body style={{ fontWeight: "600" }}>{i.title}</Body><Muted>{i.note}</Muted></View>
                <Ionicons name="chevron-forward" size={18} color={t.muted} />
              </Pressable>
            ))}
          </Card>
        </View>
      ))}
    </Screen>
  );
}

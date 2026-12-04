import { Ionicons } from "@expo/vector-icons";
import { Tabs } from "expo-router";
import { View } from "react-native";
import { fam, T, useTheme, type IconName } from "@/components/ui";

const ICONS: Record<string, [IconName, IconName, string]> = {
  index: ["home", "home-outline", "Home"],
  debts: ["card", "card-outline", "Debts"],
  reminders: ["calendar", "calendar-outline", "Calendar"],
  more: ["grid", "grid-outline", "More"],
  settings: ["person", "person-outline", "Profile"],
};

/** The active tab becomes a black pill holding its icon and label, inside a floating white bar. */
const tab = (name: string) => ({ focused }: { focused: boolean }) => {
  const [a, b, label] = ICONS[name]!;
  return (
    <View style={{ height: 48, width: focused ? 104 : 48, flexShrink: 0, borderRadius: 24, backgroundColor: focused ? "#16161c" : "transparent", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7 }}>
      <Ionicons name={focused ? a : b} size={21} color={focused ? "#ffffff" : "#8d8d98"} />
      {focused ? <T numberOfLines={1} ellipsizeMode="clip" style={{ color: "#ffffff", fontSize: 13, fontWeight: "700" }}>{label}</T> : null}
    </View>
  );
};

export default function TabsLayout() {
  const t = useTheme();
  return (
    <Tabs screenOptions={{
      tabBarShowLabel: false,
      tabBarStyle: { position: "absolute", left: 14, right: 14, bottom: 14, height: 68, borderRadius: 34, backgroundColor: t.card, borderTopWidth: 0, paddingTop: 10, paddingBottom: 10, elevation: 10, shadowColor: "#4a3b6b", shadowOpacity: 0.18, shadowRadius: 18, shadowOffset: { width: 0, height: 8 } },
      tabBarItemStyle: { height: 48, overflow: "visible" },
      tabBarIconStyle: { overflow: "visible" },
      headerStyle: { backgroundColor: t.wash[0] }, headerShadowVisible: false, headerTintColor: t.text,
      headerTitleStyle: { fontFamily: fam(800), fontSize: 22, color: t.text }, headerTitleAlign: "left",
    }}>
      <Tabs.Screen name="index" options={{ title: "Overview", headerShown: false, tabBarIcon: tab("index") }} />
      <Tabs.Screen name="debts" options={{ title: "Debts", tabBarIcon: tab("debts") }} />
      <Tabs.Screen name="reminders" options={{ title: "Reminders", tabBarIcon: tab("reminders") }} />
      <Tabs.Screen name="more" options={{ title: "More", tabBarIcon: tab("more") }} />
      <Tabs.Screen name="settings" options={{ title: "Settings", tabBarIcon: tab("settings") }} />
    </Tabs>
  );
}

import { Ionicons } from "@expo/vector-icons";
import { Tabs } from "expo-router";
import type { ColorValue } from "react-native";
import { useTheme, type IconName } from "@/components/ui";

const icon = (on: IconName, off: IconName) => ({ color, focused, size }: { color: ColorValue; focused: boolean; size: number }) => <Ionicons name={focused ? on : off} size={size} color={color as string} />;

export default function TabsLayout() {
  const t = useTheme();
  return (
    <Tabs screenOptions={{
      tabBarActiveTintColor: t.accent, tabBarInactiveTintColor: t.muted,
      tabBarStyle: { backgroundColor: t.card, borderTopColor: t.line, height: 62, paddingTop: 6, paddingBottom: 8 },
      tabBarLabelStyle: { fontSize: 11, fontWeight: "600" },
      headerStyle: { backgroundColor: t.bg }, headerShadowVisible: false, headerTintColor: t.text, headerTitleStyle: { fontWeight: "700", fontSize: 22 }, headerTitleAlign: "left",
    }}>
      <Tabs.Screen name="index" options={{ title: "Overview", tabBarLabel: "Overview", tabBarIcon: icon("home", "home-outline") }} />
      <Tabs.Screen name="debts" options={{ title: "Debts", tabBarIcon: icon("card", "card-outline") }} />
      <Tabs.Screen name="reminders" options={{ title: "Reminders", tabBarIcon: icon("notifications", "notifications-outline") }} />
      <Tabs.Screen name="more" options={{ title: "More", tabBarIcon: icon("grid", "grid-outline") }} />
      <Tabs.Screen name="settings" options={{ title: "Settings", tabBarIcon: icon("settings", "settings-outline") }} />
    </Tabs>
  );
}

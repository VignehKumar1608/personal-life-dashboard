import { Tabs } from "expo-router";
import { useTheme } from "@/components/ui";

export default function TabsLayout() {
  const t = useTheme();
  return (
    <Tabs screenOptions={{ tabBarActiveTintColor: t.accent, tabBarStyle: { backgroundColor: t.card, borderTopColor: t.line }, headerStyle: { backgroundColor: t.card }, headerTintColor: t.text }}>
      <Tabs.Screen name="index" options={{ title: "Overview", tabBarLabel: "Overview" }} />
      <Tabs.Screen name="debts" options={{ title: "Debts" }} />
      <Tabs.Screen name="reminders" options={{ title: "Reminders" }} />
      <Tabs.Screen name="more" options={{ title: "More" }} />
      <Tabs.Screen name="settings" options={{ title: "Settings" }} />
    </Tabs>
  );
}

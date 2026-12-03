import { Ionicons } from "@expo/vector-icons";
import { Tabs } from "expo-router";
import { View, type ColorValue } from "react-native";
import { fam, useTheme, type IconName } from "@/components/ui";

/** Active tab sits in a lit circle, like the reference's dark pill bar. */
const icon = (on: IconName, off: IconName, lit: string) => ({ color, focused, size }: { color: ColorValue; focused: boolean; size: number }) => (
  <View style={{ width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center", backgroundColor: focused ? lit : "transparent" }}>
    <Ionicons name={focused ? on : off} size={size - 2} color={focused ? "#0f2a1c" : (color as string)} />
  </View>
);

export default function TabsLayout() {
  const t = useTheme();
  return (
    <Tabs screenOptions={{
      tabBarShowLabel: false, tabBarActiveTintColor: "#0f2a1c", tabBarInactiveTintColor: "#8fa398",
      tabBarStyle: { position: "absolute", left: 18, right: 18, bottom: 16, height: 66, borderRadius: 33, backgroundColor: t.bar, borderTopWidth: 0, paddingTop: 10, paddingBottom: 10, elevation: 8, shadowColor: "#000", shadowOpacity: 0.25, shadowRadius: 14, shadowOffset: { width: 0, height: 6 } },
      tabBarItemStyle: { height: 46 },
      headerStyle: { backgroundColor: t.bg }, headerShadowVisible: false, headerTintColor: t.text,
      headerTitleStyle: { fontFamily: fam(800), fontSize: 22, color: t.text }, headerTitleAlign: "left",
    }}>
      <Tabs.Screen name="index" options={{ title: "Overview", headerShown: false, tabBarIcon: icon("home", "home-outline", "#7cc7a0") }} />
      <Tabs.Screen name="debts" options={{ title: "Debts", tabBarIcon: icon("card", "card-outline", "#7cc7a0") }} />
      <Tabs.Screen name="reminders" options={{ title: "Reminders", tabBarIcon: icon("notifications", "notifications-outline", "#7cc7a0") }} />
      <Tabs.Screen name="more" options={{ title: "More", tabBarIcon: icon("grid", "grid-outline", "#7cc7a0") }} />
      <Tabs.Screen name="settings" options={{ title: "Settings", tabBarIcon: icon("settings", "settings-outline", "#7cc7a0") }} />
    </Tabs>
  );
}

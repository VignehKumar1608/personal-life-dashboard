import { Ionicons } from "@expo/vector-icons";
import { Tabs } from "expo-router";
import { Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { fam, T, useTheme, type IconName } from "@/components/ui";

interface BottomTabBarProps {
  state: { index: number; routes: { key: string; name: string }[] };
  navigation: { emit: (e: { type: "tabPress"; target: string; canPreventDefault: boolean }) => { defaultPrevented: boolean }; navigate: (name: string) => void };
}

const ICONS: Record<string, [IconName, IconName, string]> = {
  index: ["home", "home-outline", "Home"],
  debts: ["card", "card-outline", "Debts"],
  reminders: ["calendar", "calendar-outline", "Calendar"],
  more: ["grid", "grid-outline", "More"],
  settings: ["person", "person-outline", "Profile"],
};

/** Floating white pill; the active tab becomes a black pill holding its icon and label. */
function PillBar({ state, navigation }: BottomTabBarProps) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ position: "absolute", left: 16, right: 16, bottom: Math.max(14, insets.bottom), height: 68, borderRadius: 34, backgroundColor: t.card, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 8, shadowColor: "#4a3b6b", shadowOpacity: 0.18, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 10 }}>
      {state.routes.map((route, i) => {
        const on = state.index === i;
        const [a, b, label] = ICONS[route.name] ?? ["ellipse", "ellipse-outline", route.name];
        const press = () => {
          const ev = navigation.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
          if (!on && !ev.defaultPrevented) navigation.navigate(route.name);
        };
        return (
          <Pressable key={route.key} accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{ selected: on }} onPress={press}
            style={{ height: 50, minWidth: 50, paddingHorizontal: on ? 16 : 12, borderRadius: 25, backgroundColor: on ? t.bar : "transparent", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 }}>
            <Ionicons name={on ? a : b} size={21} color={on ? "#fff" : t.muted} />
            {on ? <T style={{ color: "#fff", fontSize: 14, fontWeight: "700" }}>{label}</T> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

export default function TabsLayout() {
  const t = useTheme();
  return (
    <Tabs tabBar={(p) => <PillBar {...(p as unknown as BottomTabBarProps)} />} screenOptions={{
      headerStyle: { backgroundColor: t.wash[0] }, headerShadowVisible: false, headerTintColor: t.text,
      headerTitleStyle: { fontFamily: fam(800), fontSize: 22, color: t.text }, headerTitleAlign: "left",
    }}>
      <Tabs.Screen name="index" options={{ title: "Overview", headerShown: false }} />
      <Tabs.Screen name="debts" options={{ title: "Debts" }} />
      <Tabs.Screen name="reminders" options={{ title: "Reminders" }} />
      <Tabs.Screen name="more" options={{ title: "More" }} />
      <Tabs.Screen name="settings" options={{ title: "Settings" }} />
    </Tabs>
  );
}

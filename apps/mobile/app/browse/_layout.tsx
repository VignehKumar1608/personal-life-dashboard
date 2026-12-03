import { Stack } from "expo-router";
import { fam, useTheme } from "@/components/ui";

export default function BrowseLayout() {
  const t = useTheme();
  return <Stack screenOptions={{ headerStyle: { backgroundColor: t.wash[0] }, headerShadowVisible: false, headerTintColor: t.text, headerTitleStyle: { fontFamily: fam(800), color: t.text }, headerBackTitle: "More" }} />;
}

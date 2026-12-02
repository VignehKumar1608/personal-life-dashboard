import { Stack } from "expo-router";
import { useTheme } from "@/components/ui";

export default function BrowseLayout() {
  const t = useTheme();
  return <Stack screenOptions={{ headerStyle: { backgroundColor: t.card }, headerTintColor: t.text, headerBackTitle: "More" }} />;
}

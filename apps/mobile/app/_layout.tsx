import { Stack, useRouter, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import * as Notifications from "expo-notifications";
import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, Inter_800ExtraBold, useFonts } from "@expo-google-fonts/inter";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SessionProvider, useSession } from "@/lib/session";

function Gate() {
  const { ready, signedIn } = useSession();
  const segments = useSegments();
  const router = useRouter();
  useEffect(() => {
    if (!ready) return;
    const onLogin = segments[0] === "login";
    if (!signedIn && !onLogin) router.replace("/login");
    else if (signedIn && onLogin) router.replace("/");
  }, [ready, signedIn, segments, router]);

  // Tapping a reminder notification opens the reminders tab.
  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener(() => router.push("/reminders"));
    return () => sub.remove();
  }, [router]);

  return (
    <>
      <StatusBar style="auto" />
      <Stack screenOptions={{ headerShown: false }} />
    </>
  );
}

export default function Root() {
  const [loaded, fontError] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, Inter_800ExtraBold });
  // Wait for the font so text never jumps; if it cannot load, carry on with the system font.
  if (!loaded && !fontError) return null;
  return (
    <SessionProvider>
      <Gate />
    </SessionProvider>
  );
}

/** Shown instead of closing the app when a screen throws, so the cause can be read and reported. */
export function ErrorBoundary({ error, retry }: { error: Error; retry: () => void }) {
  return (
    <View style={{ flex: 1, backgroundColor: "#f7f4fb", padding: 24, paddingTop: 64, gap: 12 }}>
      <Text style={{ fontSize: 22, fontWeight: "700", color: "#16161c" }}>Something went wrong</Text>
      <ScrollView style={{ flex: 1 }}><Text selectable style={{ color: "#d8453b", fontSize: 13 }}>{String(error?.stack ?? error?.message ?? error).slice(0, 1500)}</Text></ScrollView>
      <Pressable onPress={retry} style={{ backgroundColor: "#16161c", borderRadius: 999, padding: 16, alignItems: "center" }}><Text style={{ color: "#fff", fontWeight: "700" }}>Try again</Text></Pressable>
    </View>
  );
}

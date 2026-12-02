import { Stack, useRouter, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import * as Notifications from "expo-notifications";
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
  return (
    <SessionProvider>
      <Gate />
    </SessionProvider>
  );
}

import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import type { Api } from "./client";

export type PushResult = { ok: true } | { ok: false; reason: string };

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
});

/**
 * Asks for permission, gets this phone's FCM token and registers it with the server.
 * The token goes straight to our own server; Expo's push service is not involved.
 */
export async function enablePush(api: Api): Promise<PushResult> {
  if (Platform.OS !== "android") return { ok: false, reason: "Push is only set up for Android." };
  if (!Device.isDevice) return { ok: false, reason: "Notifications need a real phone, not an emulator." };
  await Notifications.setNotificationChannelAsync("reminders", { name: "Reminders", importance: Notifications.AndroidImportance.HIGH });
  let { status } = await Notifications.getPermissionsAsync();
  if (status !== "granted") status = (await Notifications.requestPermissionsAsync()).status;
  if (status !== "granted") return { ok: false, reason: "Notifications are blocked. Allow them for this app in Android settings." };
  try {
    const t = await Notifications.getDevicePushTokenAsync();
    await api("/devices/android", { method: "POST", body: { token: String(t.data), label: Device.modelName ?? Constants.deviceName ?? "Android phone" } });
    return { ok: true };
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : "Could not register for notifications" };
  }
}

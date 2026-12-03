import { File, Paths } from "expo-file-system";
import { getContentUriAsync } from "expo-file-system/legacy";
import * as IntentLauncher from "expo-intent-launcher";
import * as Sharing from "expo-sharing";

/** A file name that is safe to write into the cache folder. */
export const safeFileName = (name: string) => name.replace(/[^\w.\- ]+/g, "_").replace(/^\.+/, "").slice(0, 120) || "document";

/** Downloads an API file (sent with the session token) into the app's cache and returns it. */
export async function downloadToCache(url: string, token: string, fileName: string): Promise<File> {
  const dest = new File(Paths.cache, safeFileName(fileName));
  if (dest.exists) dest.delete();
  return File.downloadFileAsync(url, dest, { headers: { authorization: `Bearer ${token}` } });
}

/** Opens the file in whichever installed app can show it (PDF viewer, gallery, ...). */
export async function viewFile(file: File, mimeType: string): Promise<void> {
  const data = await getContentUriAsync(file.uri);
  await IntentLauncher.startActivityAsync("android.intent.action.VIEW", { data, flags: 1, type: mimeType });
}

/** Share sheet: save to Drive or Files, send on, and so on. */
export async function shareFile(file: File, mimeType: string): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) throw new Error("Sharing is not available on this phone");
  await Sharing.shareAsync(file.uri, { mimeType, dialogTitle: "Save or share" });
}

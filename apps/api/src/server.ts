import { buildApp } from "./app.js";
import { loadDotEnv, loadEnv } from "./env.js";
import { startScheduler } from "./scheduler.js";

loadDotEnv();
const env = loadEnv();
const { app, ctx, notifier } = await buildApp({ env });
await app.listen({ port: env.PORT, host: "0.0.0.0" });
if (env.S3_ENDPOINT && env.S3_BUCKET && env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY) {
  // Shape only, never the key itself: lets a wrong paste be spotted from the host log.
  const k = env.S3_ACCESS_KEY_ID.trim().replace(/^["']+|["']+$/g, "");
  console.log(`Files: bucket "${env.S3_BUCKET.trim()}" at ${env.S3_ENDPOINT}; key id is ${k.length} characters${/^[A-Za-z0-9]+$/.test(k) ? "" : ", with characters that do not belong in a key id"}`);
} else {
  console.log("Files: local folder (set the S3_ values to keep files across restarts)");
}
console.log(`API listening on :${env.PORT}; push ${notifier.enabled ? "on" : "off (set VAPID keys or FCM_SERVICE_ACCOUNT_JSON to enable)"}`);
const stop = startScheduler(ctx, notifier, env.SCHEDULER_INTERVAL_SECONDS);
for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, async () => {
    stop();
    await app.close();
    process.exit(0);
  });
}

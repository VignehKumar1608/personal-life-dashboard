import { buildApp } from "./app.js";
import { loadDotEnv, loadEnv } from "./env.js";
import { startScheduler } from "./scheduler.js";

loadDotEnv();
const env = loadEnv();
const { app, ctx, notifier } = await buildApp({ env });
await app.listen({ port: env.PORT, host: "0.0.0.0" });
console.log(`API listening on :${env.PORT}; push ${notifier.enabled ? "on" : "off (set VAPID keys or FCM_SERVICE_ACCOUNT_FILE to enable)"}`);
const stop = startScheduler(ctx, notifier, env.SCHEDULER_INTERVAL_SECONDS);
for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, async () => {
    stop();
    await app.close();
    process.exit(0);
  });
}

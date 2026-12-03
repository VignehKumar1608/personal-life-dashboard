# Deploying

Three pieces: the database (Neon, already online), the API (Render free), the web app (Vercel free) and the Android APK (Expo EAS).
Do them in this order, because each needs the address of the one before.

Keep every secret in the host's settings page. Never commit them, and never paste them in chat.

## 1. API on Render (free)

1. Push this repo to GitHub (it already is), then in Render choose **New > Blueprint** and pick the repo. It reads `render.yaml`.
2. When asked, fill in:
   - `DATABASE_URL`: your Neon connection string (the same one in `apps/api/.env`).
   - `DATA_ENCRYPTION_KEY`: **the same value you use locally**. A different key cannot read your existing encrypted data.
   - `WEB_ORIGIN`: leave a placeholder for now; set it to your Vercel address in step 2 and redeploy.
   - `LLM_BASE_URL`, `LLM_MODEL`, `LLM_API_KEY`: your Groq values.
   - `VAPID_*`: only if you set up web push.
3. After the first deploy you get `https://life-dashboard-api-xxxx.onrender.com`. Open `/health`; it should say `{"ok":true}`.
4. Create the owner login once, from your PC (it writes to the same Neon database): `pnpm --filter @pld/api owner:create --totp`. Skip this if your owner already exists in Neon, which it does if you have been logging in with the cloud database.

### Keep it awake
Free Render services sleep after about 15 minutes without traffic, and a sleeping API cannot send reminders.
Add a free monitor (UptimeRobot or cron-job.org) that requests `https://<your-api>/health` every 5 minutes.
That uses about 744 of the 750 free hours a month, so run only this one service on the free plan.

### Documents
The free plan's disk is wiped on every restart, so **uploaded document files will be lost**. Everything else is in the database and is safe. For documents to last, use a paid Render disk, or tell me and I will move file storage to an object store.

## 2. Web on Vercel (free)

1. In Vercel choose **Add New > Project**, pick the repo, and set **Root Directory** to `apps/web`.
2. Add one environment variable: `API_URL` = your Render address (no trailing slash).
3. Deploy. You get `https://something.vercel.app`.
4. Go back to Render, set `WEB_ORIGIN` to that Vercel address, and redeploy the API.

The browser talks only to the Vercel address; `/api/...` is forwarded to Render, so the login cookie stays same-site.

## 3. Android APK

1. Free Expo account, then `npm i -g eas-cli` and `eas login`.
2. In `apps/mobile`: `eas build -p android --profile preview`. First time it offers to create a signing key; say yes. It prints a download link for the APK.
3. Install the APK on your phone (allow installs from your browser). At login enter the Render address (`https://...onrender.com`) as the server.
4. Push notifications need a Firebase project and `google-services.json` in `apps/mobile` before building. Without it the app works fully, but reminders will not push to the phone.

## Updating later
Push to `main`. Render and Vercel redeploy by themselves. The APK only needs rebuilding when the app code (`apps/mobile`) changes.

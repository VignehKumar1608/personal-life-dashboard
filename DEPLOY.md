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
4. Push notifications need Firebase: see the next section. Without it the app works fully, but reminders will not push to the phone.

### Phone push notifications (Firebase, free)
1. Go to https://console.firebase.google.com, **Add project** (turn Google Analytics off, it is not needed).
2. In the project, **Add app > Android**. Package name: `app.lifedashboard.personal`. Register it and download `google-services.json`. Skip the remaining steps.
3. Project settings (gear) > **Service accounts** > **Generate new private key**. A second JSON file downloads. Keep both files private; never commit them.
4. Render > `life-dashboard-api` > **Environment**: add `FCM_SERVICE_ACCOUNT_JSON` and paste the **entire contents** of the service-account JSON file. Save; Render redeploys.
5. Give the build the first file. In `apps/mobile` run (answer the prompts if it asks):
   `npx eas-cli@latest env:create --scope project --name GOOGLE_SERVICES_JSON --type file --value ./google-services.json --environment preview --visibility sensitive`
6. Build a new APK (`eas build -p android --profile preview`) and install it.
7. In the app: **Settings > Turn on notifications**, allow the Android prompt, then **Send a test**.

## Updating later
Push to `main`. Render and Vercel redeploy by themselves. The APK only needs rebuilding when the app code (`apps/mobile`) changes.

## Keep documents after restarts (free file storage)

The free Render disk is wiped on every restart, so uploaded files must live in a bucket. Backblaze B2 needs no card; Cloudflare R2 asks for one but is also free for this size.

**Backblaze B2**
1. Sign up at backblaze.com, open **B2 Cloud Storage**, then **Create a Bucket**. Name it, keep it **Private**.
2. Under **Application Keys**, create a key limited to that bucket. Copy the key ID and the application key (shown once).
3. The bucket page shows its **Endpoint** (like `https://s3.us-west-004.backblazeb2.com`).

**Cloudflare R2** (alternative): create a bucket, then **Manage R2 API Tokens** → token with Object Read & Write. Endpoint is `https://<account-id>.r2.cloudflarestorage.com`.

**Render → your API service → Environment**, add:
- `S3_ENDPOINT` (the endpoint above)
- `S3_BUCKET` (the bucket name)
- `S3_ACCESS_KEY_ID` and `S3_SECRET_ACCESS_KEY`
- `S3_REGION` only if the endpoint names one (B2 example: `us-west-004`); R2 needs none.

Files are encrypted by the server before they are uploaded, so the bucket only holds unreadable data. Files uploaded before this change are not moved: upload them again.

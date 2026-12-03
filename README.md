# Personal Life Dashboard

Private, single-user dashboard for finances, debts, insurance, home construction and personal records.
Android (Expo) and responsive web (Next.js) on one TypeScript monorepo.

## Packages

| Package | What it does |
| --- | --- |
| `packages/finance-engine` | Deterministic money maths: EMI and amortisation schedules, debt payoff simulator (avalanche, snowball, custom, cash-flow-first, hybrid), scenario comparison, required extra payment for a target date, cash-flow summary, month-by-month cash projection (staged construction loans with pre-EMI interest, gold/bullet loans, interest-only and informal debts, shared payments, rate changes, salary growth, shortfall and reserve flags), payment de-duplication. All amounts are integer paise. The AI assistant calls this; it never does arithmetic itself. |
| `apps/api` | Fastify API for the single owner: login (password + optional authenticator code, hashed session tokens, lockout), debts with payments (split into principal and interest, no double counting, corrections keep history), insurance policies, one shared reminder system with a server-side scheduler (Web Push; Android FCM plugs into the same `Notifier` interface), recurring income and bills, planned one-off items, monthly cash-flow report, dashboard summary with a 24-month projection, and full JSON export. |
| `apps/web` | Next.js web app (responsive, light/dark): sign in, overview with 24-month cash chart and alerts, debts with payment recording and repayment schedules, insurance with renewal tracking, reminders. Talks to the API through `/api` so the session cookie stays same-site. |
| `packages/db` | Prisma/Postgres schema. Sensitive fields (`*Enc`) are encrypted by the API before storage. |

Planned: `apps/mobile` (Android).

## Develop

Needs Node 22, pnpm and Postgres 16.

```sh
pnpm install
cp apps/api/.env.example apps/api/.env    # set DATA_ENCRYPTION_KEY; the API and owner script read this file
cp packages/db/.env.example packages/db/.env   # database address for migrations
pnpm --filter @pld/db exec prisma migrate deploy
OWNER_EMAIL=you@example.com OWNER_PASSWORD='12+ characters' pnpm --filter @pld/api owner:create --totp
pnpm --filter @pld/api dev
pnpm --filter @pld/web dev      # http://localhost:3000 (API_URL defaults to http://localhost:4000)
pnpm test    # API tests use TEST_DATABASE_URL (default postgresql://pld:pld@localhost:5432/pld_test)
```

All money in the API is integer paise; dates are `YYYY-MM-DD` in Asia/Kolkata.

### Push notifications

Reminders are stored on the server and a scheduler (`apps/api/src/scheduler.ts`, runs every minute) sends them, so they arrive when no app is open. Each one is claimed before sending (no double sends, even with two processes), several missed ones for the same due date collapse into one, temporary failures retry up to 5 times, and devices the browser reports as gone are removed.

To enable browser push, create keys once and put them in `apps/api/.env`:

```sh
npx web-push generate-vapid-keys
```

Then open Reminders in the web app and press "Turn on". Without keys, reminders still show in the app. On iPhone, add the site to the Home Screen first (needed for web push). Push needs HTTPS in production.

### Security notes

- No sign-up route. The owner is created once from the command line.
- Loan account numbers, policy numbers, nominee details and the authenticator secret are encrypted with AES-256-GCM before they reach the database. Lists show them masked; revealing one is written to the audit log.
- Session cookies are httpOnly, SameSite=Strict, and only a SHA-256 hash of the token is stored. Requests from other origins are refused.
- Keep `DATA_ENCRYPTION_KEY` out of the repo and backed up separately: without it the encrypted fields cannot be read.

Personal figures never go in this repo. Tests use made-up sample data; files named `*.private.test.ts` are git-ignored for checks against real numbers.

## Android app (`apps/mobile`)

Expo (React Native) app: sign in, overview, debts, reminders with Done / Tomorrow / Skip, and push notifications. The More tab opens tasks (add and complete), savings and holdings, health (appointments, medicines, latest readings), career, knowledge search and the assistant. Creating and editing records beyond tasks is done on the web. It talks to the same API with a bearer token kept in the phone's secure storage (`POST /auth/login` with `"client": "mobile"`), and only to an `https://` server address. The Firebase file is optional for a first try: `app.config.js` leaves it out when `google-services.json` is missing, so `npx expo start` works in Expo Go before push is set up.

It is outside the pnpm workspace (Metro needs a flat install) and has its own CI job:

```bash
cd apps/mobile && npm ci && npm run typecheck && npm test && npm run bundle
```

**Turning on push (one-time, needs your Firebase account)**
1. In the Firebase console create a project and add an Android app with package name `app.lifedashboard.personal`. Download `google-services.json` into `apps/mobile/` (git-ignored).
2. Project settings, Service accounts, generate a private key. Save it on the server, outside the repo, and set `FCM_SERVICE_ACCOUNT_FILE` to its path in the API's environment.
3. Build the app: `cd apps/mobile && npx expo prebuild --platform android && cd android && ./gradlew assembleRelease` (or EAS Build), and install the APK.
4. Open the app, sign in, Settings, Turn on notifications, then Send a test.

Notifications go from your server straight to Firebase; Expo's push service is not used. Not yet tried on a real phone.

## Document vault

Upload PDFs, images, Word, Excel, text and CSV files (up to 25 MB) with a type, tags, related person, expiry date and important dates. Files are checked by content, encrypted with `DATA_ENCRYPTION_KEY` and stored under `DOCUMENT_STORAGE_DIR` (default `./data/documents`, git-ignored). **Back that folder up together with the key; without either, the files cannot be opened.** Each document keeps its version history, can be linked to a loan, policy or construction project, and an expiry date or important date creates a reminder.

"Read with AI" (needs a model, see "AI models") summarises a PDF, image, Word, Excel or text file and suggests dates, amounts and rates with the exact quote. These are drafts you accept or reject one by one. Accepting a date fills only that document's own dates; amounts and rates are never written into loans or policies. Health and identity documents are sent only if you allow it for that request. Search covers titles, descriptions, tags, file names and the text inside PDF, Word, Excel, text and CSV files (the newest version of each), with a snippet showing where it matched. The text is stored encrypted like the file and decrypted in memory only while searching; photos and scanned images are not read (no OCR). Files stored before this existed are indexed by `POST /documents/reindex`. "Read with AI" also works on Word and Excel files: they are converted to text on the server and sent as text.

## Tasks and calendar

Tasks have an optional due date, priority, type and notes; "remind me" creates a reminder through the shared reminder system and follows edits, completion and deletion. The calendar shows one month of everything dated: loan and card payments, insurance renewals, construction milestones, document expiries and tasks. A task with its own reminder appears once. Items can be marked done from the calendar. The dashboard lists open and overdue tasks.

## Savings and investments

Savings goals track target, deadline and contributions; the page shows progress, the month the target is reached at the planned monthly amount, and the monthly amount needed to hit the deadline. Investments (FD, RD, mutual funds, stocks, gold, other) are entered by hand with no live prices: you record the current value and its date, and values older than 30 days are flagged stale. FD and RD maturity is estimated from the rate and labelled as an estimate unless you enter the bank's maturity amount. Maturity dates create reminders. All calculations are done in the finance engine.

## Health

A private record of readings (weight, blood pressure, blood sugar, heart rate, other), appointments and medicines. Reading values, notes, doses and appointment notes are encrypted at rest. Health data is never sent to the AI: the advisor only receives debt figures, and the document AI needs an explicit per-request allowance for medical files. Readings show the latest value, the change since the previous one and a 30-day average. Appointments remind the day before and on the day; a medicine's refill date reminds three days before and on the day. Reminder titles carry only the appointment title or medicine name, never the doctor, dose or notes, because they travel through push services. This is a personal record, not medical advice.

## Career

Job applications move through stages (wishlist, applied, interviewing, offer, then accepted, rejected or withdrawn); a next-step date creates a reminder for the day before and the day, and closing the application stops it. Notes are encrypted and reminder titles carry only the step and company. Certifications remind 60 and 14 days before expiry and on the day, and are flagged when expiring or expired. Skills have a current and a target level so the gap is visible, and goals have an optional date and a status. The dashboard shows next steps and expiring certifications.

## Knowledge base

Personal notes with tags, pinning and search over titles, text and tags (case-insensitive, with a snippet showing the match). A note marked private keeps its text encrypted and is searchable by title and tags only; reading a private note is written to the audit log. Normal notes are stored as plain text so they can be searched, so keep passwords and similar secrets in private notes. Notes are not sent to the AI.

## Assistant

A read-only question box over your data (`/assistant`), using the same model as the advisor. It answers by calling fixed lookups: overview and debts, upcoming reminders, open tasks, savings, construction, insurance and career. It cannot change anything and does no arithmetic of its own; for payoff plans it points to the Advisor page. Each answer is saved with the list of lookups behind it and can be deleted. Not sent to the model, by design and covered by tests: health records and health reminders, documents, knowledge notes (private or not), account and policy numbers, lender names, nominees and notes.

## Reports

The Overview page downloads a finance workbook (summary, debts, the 24-month cash projection, savings goals, insurance) and the construction page downloads the project report as PDF or Excel. Reports carry no account numbers, policy numbers, nominees or notes, and each download is written to the audit log. The PDF is a short printable summary (money, schedule, alerts, budget by category, payments still to make).

## AI models

The advisor, assistant and document reader all use one model setting and work with open models; no paid key is needed. Set these on the API:

```
LLM_BASE_URL=http://localhost:8080/v1   # any OpenAI-compatible server
LLM_MODEL=<model name the server expects>
LLM_API_KEY=                            # only if the server asks for one
```

Any server that speaks the OpenAI chat-completions protocol **and supports tool calling** works: [llama.cpp](https://github.com/ggml-org/llama.cpp) `llama-server --jinja`, [vLLM](https://docs.vllm.ai) with `--enable-auto-tool-choice` and a tool parser for your model, or LocalAI. Pick an instruction-tuned open model that is good at tool calling (the Qwen 2.5/3 Instruct, Llama 3.x Instruct and Mistral families are the usual choices; use the largest your hardware runs). Running it yourself keeps every prompt on your own machine. A hosted service that exposes open models through the same protocol also works if you prefer not to run hardware; check its current free tier and what it does with your prompts, because the advisor sends debt balances, rates and payments, the assistant sends the lookups it makes, and the document reader sends the document's text.

How the app copes with open models: all arithmetic is done in code, answers are saved as drafts you confirm, and a model that returns something unusable gets one correction round and then a plain "try again". Smaller models are less reliable at calling tools, so expect to rephrase now and then. PDFs and Word/Excel files are converted to text on the server before they are sent; images are sent only if the model has vision. If you do have an Anthropic key you can set `ANTHROPIC_API_KEY` instead (and `ADVISOR_MODEL`); `LLM_BASE_URL` wins when both are set.

## Roadmap

1. **MVP**: owner login, debts and payments, credit cards, income/expenses, cash flow, dashboard, reminders with push, insurance.
2. **Home construction (done)**: budget by category (approved, revised, paid, billed), contractors with warranties, stages with dependencies and a projected finish date, payment milestones with reminders, alerts (overruns, funding gap, delays), Excel report. Next: document vault, AI assistant.
   **Debt advisor (done)**: side-by-side strategy comparison (works with no AI), and an AI advisor that can only use the finance engine as tools; its answers are saved as drafts with the calculations behind them, and nothing changes until you confirm. Configure a model (see "AI models") to turn it on. Only debt balances, rates, payments and monthly totals are sent; account numbers, lender names, notes, documents and health data are not.
3. **Savings and investments (done), health (done), career (done), knowledge base (done), assistant (done), reports (done).** Everything in the PRD list is now built; what remains is trying it on real devices and with real keys.

## Importing debts from a file

`pnpm --filter @pld/api debts:import` adds debts from a local JSON file. Set `DEBTS_FILE` to its path. The file is an array of debt objects as accepted by `POST /debts` (amounts in paise, dates as `YYYY-MM-DD`). It refuses to run if debts already exist. Keep the file out of git: it holds real figures.

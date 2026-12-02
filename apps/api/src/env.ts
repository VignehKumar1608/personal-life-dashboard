import { z } from "zod";

const schema = z.object({
  DATABASE_URL: z.string().url(),
  DATA_ENCRYPTION_KEY: z.string().refine((v) => Buffer.from(v, "base64").length === 32, "must be 32 bytes, base64"),
  COOKIE_SECURE: z.enum(["true", "false"]).default("true").transform((v) => v === "true"),
  PORT: z.coerce.number().default(4000),
  WEB_ORIGIN: z.string().default("http://localhost:3000"),
  TIMEZONE: z.string().default("Asia/Kolkata"),
  // Web Push. Generate with: npx web-push generate-vapid-keys
  VAPID_PUBLIC_KEY: z.string().optional(),
  VAPID_PRIVATE_KEY: z.string().optional(),
  VAPID_SUBJECT: z.string().default("mailto:owner@localhost"),
  /** Android push (Firebase Cloud Messaging). Path to a Firebase service-account JSON file; keep it out of the repo. */
  FCM_SERVICE_ACCOUNT_FILE: z.string().optional(),
  /** Enables the AI debt advisor. Without it only the deterministic comparison works. */
  ANTHROPIC_API_KEY: z.string().optional(),
  ADVISOR_MODEL: z.string().default("claude-sonnet-5-5"),
  /** Where encrypted documents are stored. Back this folder up together with DATA_ENCRYPTION_KEY. */
  DOCUMENT_STORAGE_DIR: z.string().default("./data/documents"),
  MAX_UPLOAD_MB: z.coerce.number().default(25),
  /** Seconds between scheduler runs. 0 disables the scheduler (tests). */
  SCHEDULER_INTERVAL_SECONDS: z.coerce.number().default(60),
});

export type Env = z.infer<typeof schema>;
export const loadEnv = (src: NodeJS.ProcessEnv = process.env): Env => schema.parse(src);

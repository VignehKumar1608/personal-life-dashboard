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
  /** The same Firebase service-account key pasted as JSON text, for hosts with no file storage (Render free). */
  FCM_SERVICE_ACCOUNT_JSON: z.string().optional(),
  /**
   * AI features (advisor, assistant, document reader). Without a model only the deterministic parts work.
   * Option 1: any server speaking the OpenAI chat-completions protocol with tool calling (llama.cpp, vLLM, LocalAI,
   * LM Studio, or a hosted open-model service): set LLM_BASE_URL (e.g. http://localhost:8080/v1) and LLM_MODEL.
   * LLM_API_KEY is only needed if the server asks for one.
   */
  LLM_BASE_URL: z.string().url().optional(),
  LLM_API_KEY: z.string().optional(),
  LLM_MODEL: z.string().optional(),
  /** Option 2: Anthropic's API. */
  ANTHROPIC_API_KEY: z.string().optional(),
  ADVISOR_MODEL: z.string().default("claude-sonnet-5-5"),
  /** Where encrypted documents are stored. Back this folder up together with DATA_ENCRYPTION_KEY. */
  DOCUMENT_STORAGE_DIR: z.string().default("./data/documents"),
  /** Optional S3-compatible bucket (Cloudflare R2, Backblaze B2). When all four are set, files go there instead of the folder. */
  S3_ENDPOINT: z.string().url().optional(),
  S3_BUCKET: z.string().optional(),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),
  S3_REGION: z.string().default("auto"),
  MAX_UPLOAD_MB: z.coerce.number().default(25),
  /** Seconds between scheduler runs. 0 disables the scheduler (tests). */
  SCHEDULER_INTERVAL_SECONDS: z.coerce.number().default(60),
});

export type Env = z.infer<typeof schema>;

/** The model name to send: LLM_MODEL if set, else ADVISOR_MODEL. */
export const modelName = (env: Pick<Env, "LLM_MODEL" | "ADVISOR_MODEL">) => env.LLM_MODEL ?? env.ADVISOR_MODEL;
export const loadEnv = (src: NodeJS.ProcessEnv = process.env): Env => schema.parse(src);

/** Reads apps/api/.env into the environment for local runs. Values already set in the real environment win. */
export function loadDotEnv(file = ".env") {
  try {
    process.loadEnvFile(file);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
  }
}

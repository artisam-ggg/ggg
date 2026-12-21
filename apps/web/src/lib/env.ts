import { z } from "zod";
import { credentialsSchema } from "./auth-schemas";
import { gmailSchema } from "./validation/email-verification";

const booleanString = z.enum(["true", "false"]).transform((v) => v === "true");
const optionalNonEmptyString = z.preprocess(
  (value) => (value === "" ? undefined : value),
  z.string().min(1).optional(),
);
const httpsUrl = z
  .string()
  .url()
  .refine((value) => new URL(value).protocol === "https:", "must use HTTPS");

const envSchema = z.object({
  // App
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_URL: z.string().url(),
  ALLOWED_ORIGINS: z.string().optional(),
  SESSION_SECRET: z.string().min(32, "SESSION_SECRET must be at least 32 chars"),
  CSRF_SECRET: z.string().min(32, "CSRF_SECRET must be at least 32 chars"),

  // Database / cache
  DATABASE_URL: z.string().url(),
  REDIS_URL: z.string().url(),

  // Seed admin
  ADMIN_USERNAME: credentialsSchema.shape.username,
  ADMIN_PASSWORD: credentialsSchema.shape.password,

  // Stellar
  STELLAR_NETWORK: z.enum(["testnet", "public"]),
  SOROBAN_RPC_URL: z.string().url(),
  HORIZON_URL: z.string().url(),
  NETWORK_PASSPHRASE: z.string().min(1),
  ESCROW_WASM_HASH: z.string().optional(),
  NATIVE_SAC_ADDRESS: z.string().optional(),
  // USDC support (roadmap §6 reconciliation delta #1)
  USDC_ISSUER: z.string().optional(),
  USDC_SAC_ADDRESS: z.string().optional(),

  // File storage (S3 / MinIO)
  S3_ENDPOINT: z.string().url(),
  S3_REGION: z.string().min(1),
  S3_BUCKET: z.string().min(1),
  S3_ACCESS_KEY_ID: z.string().min(1),
  S3_SECRET_ACCESS_KEY: z.string().min(1),
  S3_FORCE_PATH_STYLE: booleanString.default(false),

  // Server-only Gmail SMTP credentials. Verification fails closed when unset.
  GMAIL_USER: z.preprocess((value) => (value === "" ? undefined : value), gmailSchema.optional()),
  GMAIL_APP_PASSWORD: z.preprocess(
    (value) => (typeof value === "string" ? value.replace(/\s/g, "") || undefined : value),
    z
      .string()
      .regex(/^[a-z]{16}$/, "Use a 16-letter Gmail app password")
      .optional(),
  ),

  // Month 2 #443: controlled inboxes that may receive lifecycle notices during
  // Testnet validation (comma-separated). Empty means no notice is sent; `*`
  // means every verified recipient. The subscriber reads the same variable.
  NOTICE_ALLOWLIST: optionalNonEmptyString,

  // Optional server-only PostHog query access for private admin activity and aggregate homepage metrics.
  POSTHOG_PERSONAL_API_KEY: optionalNonEmptyString,
  POSTHOG_PROJECT_ID: optionalNonEmptyString,
  POSTHOG_API_HOST: httpsUrl.default("https://us.posthog.com"),
  PUBLIC_ANALYTICS_ALLOWED_ORIGINS: optionalNonEmptyString,
});

export type Env = z.infer<typeof envSchema>;

export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const issues = result.error.issues
      .map((i) => `  - ${i.path.join(".") || "(root)"}: ${i.message}`)
      .join("\n");
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  return result.data;
}

/**
 * Validated environment singleton. Validation is lazy: the first property
 * access parses `process.env` and throws (fail closed) if any key is missing
 * or invalid. Lazy evaluation keeps unit tests that import `parseEnv` directly
 * from tripping on an incomplete test `process.env`, while app code that reads
 * `env.X` still refuses to boot on a bad environment.
 */
let cached: Env | undefined;
function loadEnv(): Env {
  cached ??= parseEnv(process.env);
  return cached;
}

export const env: Env = new Proxy({} as Env, {
  get(_target, prop: string) {
    return loadEnv()[prop as keyof Env];
  },
  has(_target, prop: string) {
    return prop in loadEnv();
  },
  ownKeys() {
    return Reflect.ownKeys(loadEnv());
  },
  getOwnPropertyDescriptor(_target, prop) {
    return Object.getOwnPropertyDescriptor(loadEnv(), prop);
  },
});

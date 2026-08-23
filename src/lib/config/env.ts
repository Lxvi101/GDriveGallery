import { z } from "zod";

/**
 * Centralized, zod-validated environment configuration.
 *
 * Validation runs at module-load time so the process refuses to bind a port
 * with a misconfigured environment instead of crashing later in a request.
 *
 * IMPORTANT: this module is imported by both server and client bundles via
 * the Next.js build graph; only NON-secret keys may be referenced from
 * client code. Server-only secrets (GOOGLE_CLIENT_SECRET, etc.) must only be
 * read in server modules. To prevent accidental leakage we deliberately do
 * NOT prefix anything with `NEXT_PUBLIC_`; all values here are server-only.
 */
const Schema = z.object({
  GOOGLE_CLIENT_ID: z.string().min(1, "GOOGLE_CLIENT_ID is required"),
  GOOGLE_CLIENT_SECRET: z.string().min(1, "GOOGLE_CLIENT_SECRET is required"),
  APP_BASE_URL: z
    .string()
    .url()
    .default("http://localhost:3000")
    .transform((v) => v.replace(/\/$/, "")),
  CACHE_DIR: z.string().optional().default(""),
  // Optional deployment password lock (HTTP Basic Auth via middleware).
  // Leave unset to disable. When set, must be at least 8 chars.
  APP_PASSWORD: z.string().min(8).optional(),
  SYNC_INTERVAL_MS: z.coerce.number().int().min(2_000).default(10_000),
  PORT: z.coerce.number().int().min(1).max(65_535).default(3000),
  LOG_LEVEL: z.enum(["trace", "debug", "info", "warn", "error", "fatal"]).default("info"),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
});

export type Env = z.infer<typeof Schema>;

function parseEnv(): Env {
  const result = Schema.safeParse(process.env);
  if (!result.success) {
    const issues = result.error.issues
      .map((i) => `  • ${i.path.join(".")}: ${i.message}`)
      .join("\n");
    // eslint-disable-next-line no-console
    console.error(`\nEnvironment configuration is invalid:\n${issues}\n`);
    throw new Error("Invalid environment configuration");
  }
  return result.data;
}

export const env: Env = parseEnv();

export const derived = {
  oauthRedirectUri: `${env.APP_BASE_URL}/api/auth/google/callback`,
} as const;

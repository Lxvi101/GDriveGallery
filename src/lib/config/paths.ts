import os from "node:os";
import path from "node:path";

import { env } from "@/lib/config/env";

/**
 * Centralized filesystem paths for the application.
 *
 * Everything mutable (encrypted credentials, SQLite DB, thumb cache, log files)
 * lives under a single `CACHE_DIR` so it's trivially backupable & deletable.
 */
function resolveBase(): string {
  if (env.CACHE_DIR && env.CACHE_DIR.length > 0) return env.CACHE_DIR;
  return path.join(os.homedir(), ".gdrive-gallery");
}

const base = resolveBase();

export const paths = {
  base,
  credentials: path.join(base, "credentials.enc"),
  credentialsSalt: path.join(base, "credentials.salt"),
  db: path.join(base, "index.db"),
  cacheDir: path.join(base, "cache"),
  thumbsDir: path.join(base, "cache", "thumbs"),
  logsDir: path.join(base, "logs"),
  logFile: path.join(base, "logs", "app.log"),
} as const;

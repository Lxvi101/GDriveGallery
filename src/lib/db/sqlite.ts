import fs from "node:fs";
import path from "node:path";

import Database, { type Database as DatabaseType } from "better-sqlite3";

import { paths } from "@/lib/config/paths";
import { logger } from "@/lib/log/logger";

import { runMigrations } from "./migrations";

let cached: DatabaseType | null = null;

/**
 * Opens (or returns the cached) SQLite handle.
 *
 * - WAL mode: many concurrent readers + a single writer with no fsync stalls.
 * - `synchronous=NORMAL`: durable across crashes with WAL, faster than FULL.
 * - `foreign_keys=ON`: just in case any future schema relies on it.
 * - `busy_timeout=5000`: forgive concurrent writes during sync ticks.
 */
export function db(): DatabaseType {
  if (cached) return cached;

  fs.mkdirSync(path.dirname(paths.db), { recursive: true });
  const handle = new Database(paths.db);

  handle.pragma("journal_mode = WAL");
  handle.pragma("synchronous = NORMAL");
  handle.pragma("foreign_keys = ON");
  handle.pragma("busy_timeout = 5000");
  handle.pragma("temp_store = MEMORY");

  runMigrations(handle);
  cached = handle;
  logger().child({ component: "db" }).info({ file: paths.db }, "sqlite ready");
  return handle;
}

/** Test-only: drop the cached handle (e.g. between tests). */
export function _resetDbForTests(): void {
  if (cached) {
    cached.close();
    cached = null;
  }
}

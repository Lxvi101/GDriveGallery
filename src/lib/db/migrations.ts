import type { Database as DatabaseType } from "better-sqlite3";

import { logger } from "@/lib/log/logger";

/**
 * Schema migrations.
 *
 * We use SQLite's `user_version` pragma as a monotonically-increasing
 * cursor. Each migration is a discrete SQL block; it runs at most once.
 *
 * Add new migrations to the `MIGRATIONS` array — never modify previous
 * entries. To "fix" a prior migration, append a corrective one.
 */

interface Migration {
  version: number;
  description: string;
  up: string;
}

const MIGRATIONS: Migration[] = [
  {
    version: 1,
    description: "initial schema",
    up: `
      CREATE TABLE IF NOT EXISTS files (
        id            TEXT PRIMARY KEY,
        name          TEXT NOT NULL,
        mime_type     TEXT NOT NULL,
        kind          TEXT NOT NULL CHECK (kind IN ('image','video')),
        size          INTEGER,
        created_time  TEXT NOT NULL,
        modified_time TEXT NOT NULL,
        width         INTEGER,
        height        INTEGER,
        duration_ms   INTEGER,
        thumbnail_link TEXT,
        md5           TEXT,
        parents       TEXT,
        trashed       INTEGER NOT NULL DEFAULT 0,
        indexed_at    INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_files_modified
        ON files (modified_time DESC);
      CREATE INDEX IF NOT EXISTS idx_files_kind_modified
        ON files (kind, modified_time DESC);
      CREATE INDEX IF NOT EXISTS idx_files_created
        ON files (created_time DESC);
      CREATE INDEX IF NOT EXISTS idx_files_name
        ON files (name COLLATE NOCASE);

      CREATE TABLE IF NOT EXISTS sync_state (
        key   TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS settings (
        key   TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS thumb_cache (
        file_id       TEXT NOT NULL,
        size          INTEGER NOT NULL,
        modified_time TEXT NOT NULL,
        bytes         INTEGER NOT NULL,
        created_at    INTEGER NOT NULL,
        PRIMARY KEY (file_id, size)
      );
    `,
  },
  {
    version: 2,
    description: "folder exclusions",
    up: `
      -- The folders the user has explicitly excluded.
      CREATE TABLE IF NOT EXISTS excluded_folders (
        folder_id   TEXT PRIMARY KEY,
        folder_name TEXT NOT NULL,
        added_at    INTEGER NOT NULL
      );

      -- Resolved descendants for each excluded folder. We cache these so
      -- query-time filtering is a single SQL JOIN; we re-resolve on demand
      -- when an exclusion is added or the cache is cleared.
      CREATE TABLE IF NOT EXISTS excluded_descendants (
        folder_id     TEXT NOT NULL,                  -- which excluded root
        descendant_id TEXT NOT NULL,                  -- folder id (root or descendant)
        PRIMARY KEY (folder_id, descendant_id),
        FOREIGN KEY (folder_id) REFERENCES excluded_folders(folder_id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_excluded_descendants_descendant
        ON excluded_descendants (descendant_id);
    `,
  },
  {
    version: 3,
    description: "thumb cache: track actual content-type",
    up: `
      -- Track the real MIME type of cached thumbnail bytes. Older code
      -- always re-encoded to WebP via sharp; the optimized path stores
      -- Drive's raw CDN bytes (usually image/jpeg or image/png) without
      -- re-encoding so it's much faster. The serve route reads this
      -- column to set the right Content-Type header.
      ALTER TABLE thumb_cache ADD COLUMN content_type TEXT NOT NULL DEFAULT 'image/webp';
    `,
  },
];

export function runMigrations(handle: DatabaseType): void {
  const log = logger().child({ component: "migrations" });
  const current = (handle.pragma("user_version", { simple: true }) as number) ?? 0;
  const pending = MIGRATIONS.filter((m) => m.version > current).sort((a, b) => a.version - b.version);
  if (pending.length === 0) {
    log.debug({ version: current }, "schema up to date");
    return;
  }

  for (const migration of pending) {
    log.info({ version: migration.version, description: migration.description }, "applying migration");
    const tx = handle.transaction(() => {
      handle.exec(migration.up);
      handle.pragma(`user_version = ${migration.version}`);
    });
    tx();
  }
  log.info({ from: current, to: pending[pending.length - 1]!.version }, "migrations complete");
}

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
  {
    version: 4,
    description: "workspaces, favorites, per-workspace exclusions",
    up: `
      -- A workspace is a saved scope + filter configuration. Users can have
      -- many; the active one is stored under settings.active_workspace_id.
      -- Files themselves are global (the sync worker walks the union of all
      -- workspace scopes), but each workspace filters at query time using
      -- its own scope subtree + its own exclusion + favorite sets.
      CREATE TABLE IF NOT EXISTS workspaces (
        id                TEXT PRIMARY KEY,
        name              TEXT NOT NULL,
        scope_mode        TEXT NOT NULL CHECK (scope_mode IN ('all','folder')),
        scope_folder_id   TEXT,
        scope_folder_name TEXT,
        sort_order        INTEGER NOT NULL DEFAULT 0,
        created_at        INTEGER NOT NULL
      );

      -- Cached descendants for each workspace's scope folder. Lets the
      -- query layer answer "is this file inside the active workspace's
      -- scope?" with a single JOIN against files.parents (json_each).
      CREATE TABLE IF NOT EXISTS workspace_scope_descendants (
        workspace_id  TEXT NOT NULL,
        descendant_id TEXT NOT NULL,
        PRIMARY KEY (workspace_id, descendant_id),
        FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_workspace_scope_desc_descendant
        ON workspace_scope_descendants (descendant_id);

      -- Per-workspace favorites. PK + cascading FK keeps things clean.
      CREATE TABLE IF NOT EXISTS favorites (
        workspace_id TEXT NOT NULL,
        file_id      TEXT NOT NULL,
        added_at     INTEGER NOT NULL,
        PRIMARY KEY (workspace_id, file_id),
        FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_favorites_file ON favorites(file_id);

      -- Migrate existing exclusions: tag them with a 'default' workspace
      -- so they don't disappear post-upgrade. We add the column nullable,
      -- backfill, then enforce NOT NULL via a CHECK in the queries.
      ALTER TABLE excluded_folders ADD COLUMN workspace_id TEXT;
      ALTER TABLE excluded_descendants ADD COLUMN workspace_id TEXT;

      -- Materialize the default workspace from the legacy settings keys
      -- (scope_mode / scope_folder_id / scope_folder_name).
      INSERT INTO workspaces (id, name, scope_mode, scope_folder_id, scope_folder_name, sort_order, created_at)
      VALUES (
        'default',
        'My Library',
        COALESCE((SELECT value FROM settings WHERE key = 'scope_mode'), 'all'),
        (SELECT value FROM settings WHERE key = 'scope_folder_id'),
        (SELECT value FROM settings WHERE key = 'scope_folder_name'),
        0,
        unixepoch() * 1000
      );

      UPDATE excluded_folders SET workspace_id = 'default' WHERE workspace_id IS NULL;
      UPDATE excluded_descendants SET workspace_id = 'default' WHERE workspace_id IS NULL;

      -- Mark the default workspace as active.
      INSERT INTO settings (key, value) VALUES ('active_workspace_id', 'default')
      ON CONFLICT(key) DO UPDATE SET value = excluded.value;
    `,
  },
];

export function runMigrations(handle: DatabaseType): void {
  const log = logger().child({ component: "migrations" });
  const current = (handle.pragma("user_version", { simple: true }) as number) ?? 0;
  const pending = MIGRATIONS.filter((m) => m.version > current).sort(
    (a, b) => a.version - b.version,
  );
  if (pending.length === 0) {
    log.debug({ version: current }, "schema up to date");
    return;
  }

  for (const migration of pending) {
    log.info(
      { version: migration.version, description: migration.description },
      "applying migration",
    );
    const tx = handle.transaction(() => {
      handle.exec(migration.up);
      handle.pragma(`user_version = ${migration.version}`);
    });
    tx();
  }
  log.info({ from: current, to: pending[pending.length - 1]!.version }, "migrations complete");
}

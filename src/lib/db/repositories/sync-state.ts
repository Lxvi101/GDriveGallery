import { db } from "@/lib/db/sqlite";

const KEYS = {
  pageToken: "page_token",
  lastFullSyncAt: "last_full_sync_at",
  lastIncrementalAt: "last_incremental_at",
  lastError: "last_error",
} as const;

function get(key: string): string | null {
  const row = db().prepare("SELECT value FROM sync_state WHERE key = ?").get(key) as
    | { value: string }
    | undefined;
  return row?.value ?? null;
}

function set(key: string, value: string | null): void {
  if (value === null) {
    db().prepare("DELETE FROM sync_state WHERE key = ?").run(key);
    return;
  }
  db()
    .prepare(
      `INSERT INTO sync_state (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    )
    .run(key, value);
}

export const syncStateRepo = {
  getPageToken: () => get(KEYS.pageToken),
  setPageToken: (v: string | null) => set(KEYS.pageToken, v),
  getLastFullSyncAt: () => get(KEYS.lastFullSyncAt),
  setLastFullSyncAt: (v: string) => set(KEYS.lastFullSyncAt, v),
  getLastIncrementalAt: () => get(KEYS.lastIncrementalAt),
  setLastIncrementalAt: (v: string) => set(KEYS.lastIncrementalAt, v),
  getLastError: () => get(KEYS.lastError),
  setLastError: (v: string | null) => set(KEYS.lastError, v),
};

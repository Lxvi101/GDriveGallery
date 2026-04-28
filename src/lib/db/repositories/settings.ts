import { db } from "@/lib/db/sqlite";

/**
 * Lightweight key/value store for global settings that don't fit into a
 * dedicated table. The big things — workspaces, exclusions, favorites —
 * each have their own table.
 */

export type ScopeMode = "all" | "folder";

const KEYS = {
  // Legacy keys (pre-v4). Still readable so the v4 migration can hydrate
  // them into the default workspace; new code should NOT read them.
  scopeMode: "scope_mode",
  scopeFolderId: "scope_folder_id",
  scopeFolderName: "scope_folder_name",
  // Active values used by the runtime.
  ownerEmail: "owner_email",
  activeWorkspaceId: "active_workspace_id",
} as const;

function get(key: string): string | null {
  const row = db().prepare("SELECT value FROM settings WHERE key = ?").get(key) as
    | { value: string }
    | undefined;
  return row?.value ?? null;
}

function set(key: string, value: string | null): void {
  if (value === null) {
    db().prepare("DELETE FROM settings WHERE key = ?").run(key);
    return;
  }
  db()
    .prepare(
      `INSERT INTO settings (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    )
    .run(key, value);
}

export interface ScopeConfig {
  mode: ScopeMode;
  folderId?: string;
  folderName?: string;
}

export const settingsRepo = {
  getOwnerEmail: () => get(KEYS.ownerEmail),
  setOwnerEmail: (email: string | null) => set(KEYS.ownerEmail, email),

  /** The workspace currently shown in the gallery. */
  getActiveWorkspaceId: () => get(KEYS.activeWorkspaceId),
  setActiveWorkspaceId: (id: string | null) => set(KEYS.activeWorkspaceId, id),

  /**
   * Legacy global scope read for the v4 migration only. Returns whatever
   * was stored in the pre-workspace settings, or null if none.
   */
  getLegacyScope(): ScopeConfig | null {
    const mode = get(KEYS.scopeMode);
    if (mode !== "all" && mode !== "folder") return null;
    if (mode === "all") return { mode: "all" };
    const folderId = get(KEYS.scopeFolderId);
    if (!folderId) return null;
    const folderName = get(KEYS.scopeFolderName) ?? folderId;
    return { mode: "folder", folderId, folderName };
  },
};

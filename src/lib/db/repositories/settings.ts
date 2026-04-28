import { db } from "@/lib/db/sqlite";

export type ScopeMode = "all" | "folder";

const KEYS = {
  scopeMode: "scope_mode",
  scopeFolderId: "scope_folder_id",
  scopeFolderName: "scope_folder_name",
  ownerEmail: "owner_email",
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
  getScope(): ScopeConfig | null {
    const mode = get(KEYS.scopeMode);
    if (mode !== "all" && mode !== "folder") return null;
    if (mode === "all") return { mode: "all" };
    const folderId = get(KEYS.scopeFolderId);
    if (!folderId) return null;
    const folderName = get(KEYS.scopeFolderName) ?? folderId;
    return { mode: "folder", folderId, folderName };
  },
  setScope(scope: ScopeConfig): void {
    set(KEYS.scopeMode, scope.mode);
    set(KEYS.scopeFolderId, scope.folderId ?? null);
    set(KEYS.scopeFolderName, scope.folderName ?? null);
  },
  clearScope(): void {
    set(KEYS.scopeMode, null);
    set(KEYS.scopeFolderId, null);
    set(KEYS.scopeFolderName, null);
  },
  getOwnerEmail: () => get(KEYS.ownerEmail),
  setOwnerEmail: (email: string | null) => set(KEYS.ownerEmail, email),
};

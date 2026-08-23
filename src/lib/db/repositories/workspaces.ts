import { nanoid } from "nanoid";

import { db } from "@/lib/db/sqlite";

/**
 * Workspaces — saved scope + filter configurations.
 *
 * Files are global (synced once from Drive); each workspace defines a scope
 * subtree, exclusions, and a favorites set. Switching the active workspace
 * is instant — it just changes which subset of the file index the gallery
 * queries.
 */

export type ScopeMode = "all" | "folder";

export interface WorkspaceRow {
  id: string;
  name: string;
  scope_mode: ScopeMode;
  scope_folder_id: string | null;
  scope_folder_name: string | null;
  sort_order: number;
  created_at: number;
}

export interface WorkspaceCreate {
  name: string;
  scope: { mode: "all" } | { mode: "folder"; folderId: string; folderName?: string };
}

export interface WorkspaceUpdate {
  name?: string;
  scope?: { mode: "all" } | { mode: "folder"; folderId: string; folderName?: string };
}

function nextSortOrder(): number {
  const row = db()
    .prepare("SELECT COALESCE(MAX(sort_order), 0) + 1 AS next FROM workspaces")
    .get() as { next: number } | undefined;
  return row?.next ?? 1;
}

export const workspacesRepo = {
  list(): WorkspaceRow[] {
    return db()
      .prepare(
        "SELECT id, name, scope_mode, scope_folder_id, scope_folder_name, sort_order, created_at FROM workspaces ORDER BY sort_order ASC, created_at ASC",
      )
      .all() as WorkspaceRow[];
  },

  byId(id: string): WorkspaceRow | undefined {
    return db()
      .prepare(
        "SELECT id, name, scope_mode, scope_folder_id, scope_folder_name, sort_order, created_at FROM workspaces WHERE id = ?",
      )
      .get(id) as WorkspaceRow | undefined;
  },

  create(input: WorkspaceCreate): WorkspaceRow {
    const id = nanoid(12);
    const sortOrder = nextSortOrder();
    const folderId = input.scope.mode === "folder" ? input.scope.folderId : null;
    const folderName = input.scope.mode === "folder" ? (input.scope.folderName ?? folderId) : null;
    db()
      .prepare(
        `INSERT INTO workspaces (id, name, scope_mode, scope_folder_id, scope_folder_name, sort_order, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(id, input.name, input.scope.mode, folderId, folderName, sortOrder, Date.now());
    return this.byId(id)!;
  },

  update(id: string, patch: WorkspaceUpdate): WorkspaceRow {
    const existing = this.byId(id);
    if (!existing) throw new Error(`Workspace ${id} not found`);
    const next: WorkspaceRow = {
      ...existing,
      ...(patch.name !== undefined ? { name: patch.name } : {}),
    };
    if (patch.scope) {
      next.scope_mode = patch.scope.mode;
      if (patch.scope.mode === "folder") {
        next.scope_folder_id = patch.scope.folderId;
        next.scope_folder_name = patch.scope.folderName ?? patch.scope.folderId;
      } else {
        next.scope_folder_id = null;
        next.scope_folder_name = null;
      }
    }
    db()
      .prepare(
        `UPDATE workspaces SET name = ?, scope_mode = ?, scope_folder_id = ?, scope_folder_name = ?
         WHERE id = ?`,
      )
      .run(next.name, next.scope_mode, next.scope_folder_id, next.scope_folder_name, id);
    return this.byId(id)!;
  },

  remove(id: string): void {
    db().prepare("DELETE FROM workspaces WHERE id = ?").run(id);
  },

  count(): number {
    return (db().prepare("SELECT COUNT(*) AS c FROM workspaces").get() as { c: number }).c;
  },

  /** Replace the cached descendant set for a workspace's scope folder. */
  setScopeDescendants(workspaceId: string, descendantIds: Iterable<string>): void {
    const tx = db().transaction((ids: string[]) => {
      db()
        .prepare("DELETE FROM workspace_scope_descendants WHERE workspace_id = ?")
        .run(workspaceId);
      const stmt = db().prepare(
        "INSERT OR IGNORE INTO workspace_scope_descendants (workspace_id, descendant_id) VALUES (?, ?)",
      );
      for (const id of ids) stmt.run(workspaceId, id);
    });
    tx(Array.from(descendantIds));
  },

  getScopeDescendants(workspaceId: string): Set<string> {
    const rows = db()
      .prepare("SELECT descendant_id FROM workspace_scope_descendants WHERE workspace_id = ?")
      .all(workspaceId) as Array<{ descendant_id: string }>;
    return new Set(rows.map((r) => r.descendant_id));
  },

  /** Union of every workspace's scope (used by the sync worker). */
  getAllScopes(): WorkspaceRow[] {
    return this.list();
  },
};

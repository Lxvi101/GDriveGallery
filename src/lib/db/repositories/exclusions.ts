import { db } from "@/lib/db/sqlite";

/**
 * Per-workspace folder-exclusion repository.
 *
 * Two tables:
 *   - `excluded_folders`        — user-facing list of excluded roots
 *   - `excluded_descendants`    — flattened (folder_id → descendant_id) cache
 *
 * Both carry a `workspace_id` column so each workspace has its own isolated
 * exclusion list. Filtering at query time happens entirely against
 * `excluded_descendants` via SQLite's JSON1 (`json_each`) — see
 * `filesRepo.list()`.
 */

export interface ExcludedFolder {
  workspace_id: string;
  folder_id: string;
  folder_name: string;
  added_at: number;
}

export const exclusionsRepo = {
  list(workspaceId: string): ExcludedFolder[] {
    return db()
      .prepare(
        `SELECT workspace_id, folder_id, folder_name, added_at
         FROM excluded_folders WHERE workspace_id = ?
         ORDER BY added_at DESC`,
      )
      .all(workspaceId) as ExcludedFolder[];
  },

  exists(workspaceId: string, folderId: string): boolean {
    const row = db()
      .prepare("SELECT 1 FROM excluded_folders WHERE workspace_id = ? AND folder_id = ?")
      .get(workspaceId, folderId);
    return row != null;
  },

  upsert(workspaceId: string, folderId: string, folderName: string): void {
    db()
      .prepare(
        `INSERT INTO excluded_folders (workspace_id, folder_id, folder_name, added_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(folder_id) DO UPDATE SET
           folder_name = excluded.folder_name,
           workspace_id = excluded.workspace_id`,
      )
      .run(workspaceId, folderId, folderName, Date.now());
  },

  remove(workspaceId: string, folderId: string): void {
    db()
      .prepare("DELETE FROM excluded_folders WHERE workspace_id = ? AND folder_id = ?")
      .run(workspaceId, folderId);
    db()
      .prepare("DELETE FROM excluded_descendants WHERE workspace_id = ? AND folder_id = ?")
      .run(workspaceId, folderId);
  },

  setDescendants(workspaceId: string, folderId: string, descendantIds: Iterable<string>): void {
    const tx = db().transaction((ids: string[]) => {
      db()
        .prepare(
          "DELETE FROM excluded_descendants WHERE workspace_id = ? AND folder_id = ?",
        )
        .run(workspaceId, folderId);
      const stmt = db().prepare(
        `INSERT OR IGNORE INTO excluded_descendants (workspace_id, folder_id, descendant_id)
         VALUES (?, ?, ?)`,
      );
      for (const id of ids) stmt.run(workspaceId, folderId, id);
    });
    tx(Array.from(descendantIds));
  },

  /**
   * Number of files in the local index that fall under the given excluded
   * folder (in this workspace) and would be hidden by the query filter.
   */
  hiddenFileCount(workspaceId: string, folderId: string): number {
    const row = db()
      .prepare(
        `SELECT COUNT(DISTINCT files.id) AS c
         FROM files, json_each(files.parents) AS p
         JOIN excluded_descendants ed
           ON ed.descendant_id = p.value
          AND ed.workspace_id = ?
          AND ed.folder_id = ?
         WHERE files.trashed = 0`,
      )
      .get(workspaceId, folderId) as { c: number } | undefined;
    return row?.c ?? 0;
  },
};

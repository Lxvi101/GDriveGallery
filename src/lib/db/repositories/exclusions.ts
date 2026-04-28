import { db } from "@/lib/db/sqlite";

/**
 * Folder-exclusion repository.
 *
 * Two tables:
 *   - `excluded_folders`        — user-facing list of excluded roots
 *   - `excluded_descendants`    — flattened (folder_id → descendant_id) cache
 *
 * Filtering at query time happens entirely against `excluded_descendants`
 * via SQLite's JSON1 (`json_each`) — see `filesRepo.list()`.
 */

export interface ExcludedFolder {
  folder_id: string;
  folder_name: string;
  added_at: number;
}

export const exclusionsRepo = {
  list(): ExcludedFolder[] {
    return db()
      .prepare("SELECT folder_id, folder_name, added_at FROM excluded_folders ORDER BY added_at DESC")
      .all() as ExcludedFolder[];
  },

  exists(folderId: string): boolean {
    const row = db().prepare("SELECT 1 FROM excluded_folders WHERE folder_id = ?").get(folderId);
    return row != null;
  },

  /** Insert (or update name of) an exclusion. Descendants are recorded separately. */
  upsert(folderId: string, folderName: string): void {
    db()
      .prepare(
        `INSERT INTO excluded_folders (folder_id, folder_name, added_at)
         VALUES (?, ?, ?)
         ON CONFLICT(folder_id) DO UPDATE SET folder_name = excluded.folder_name`,
      )
      .run(folderId, folderName, Date.now());
  },

  remove(folderId: string): void {
    // Cascade deletes the descendants row.
    db().prepare("DELETE FROM excluded_folders WHERE folder_id = ?").run(folderId);
  },

  /** Replace the descendant set for an excluded folder (atomic). */
  setDescendants(folderId: string, descendantIds: Iterable<string>): void {
    const tx = db().transaction((ids: string[]) => {
      db().prepare("DELETE FROM excluded_descendants WHERE folder_id = ?").run(folderId);
      const stmt = db().prepare(
        "INSERT OR IGNORE INTO excluded_descendants (folder_id, descendant_id) VALUES (?, ?)",
      );
      for (const id of ids) stmt.run(folderId, id);
    });
    tx(Array.from(descendantIds));
  },

  /**
   * Number of files in the local index that fall under the given excluded
   * folder (and would be hidden by the query filter).
   */
  hiddenFileCount(folderId: string): number {
    const row = db()
      .prepare(
        `SELECT COUNT(DISTINCT files.id) AS c
         FROM files, json_each(files.parents) AS p
         JOIN excluded_descendants ed
           ON ed.descendant_id = p.value
          AND ed.folder_id = ?
         WHERE files.trashed = 0`,
      )
      .get(folderId) as { c: number } | undefined;
    return row?.c ?? 0;
  },

  /** Total descendants registered across all exclusions (debug/health). */
  descendantCount(): number {
    const row = db().prepare("SELECT COUNT(*) AS c FROM excluded_descendants").get() as
      | { c: number }
      | undefined;
    return row?.c ?? 0;
  },
};

import { db } from "@/lib/db/sqlite";

/**
 * Per-workspace favorites.
 *
 * Same file id can be favorited in some workspaces and not in others, which
 * is what users want when their workspaces represent distinct contexts.
 */

export const favoritesRepo = {
  isFavorite(workspaceId: string, fileId: string): boolean {
    return (
      db()
        .prepare("SELECT 1 FROM favorites WHERE workspace_id = ? AND file_id = ?")
        .get(workspaceId, fileId) != null
    );
  },

  add(workspaceId: string, fileId: string): void {
    db()
      .prepare(
        `INSERT INTO favorites (workspace_id, file_id, added_at) VALUES (?, ?, ?)
         ON CONFLICT(workspace_id, file_id) DO NOTHING`,
      )
      .run(workspaceId, fileId, Date.now());
  },

  remove(workspaceId: string, fileId: string): void {
    db()
      .prepare("DELETE FROM favorites WHERE workspace_id = ? AND file_id = ?")
      .run(workspaceId, fileId);
  },

  count(workspaceId: string): number {
    return (
      db()
        .prepare("SELECT COUNT(*) AS c FROM favorites WHERE workspace_id = ?")
        .get(workspaceId) as { c: number }
    ).c;
  },

  /**
   * Bulk lookup: given a set of file ids, return which are favorited.
   * Used to decorate the file list with `isFavorite` flags efficiently.
   */
  whichAreFavorites(workspaceId: string, fileIds: string[]): Set<string> {
    if (fileIds.length === 0) return new Set();
    const placeholders = fileIds.map(() => "?").join(",");
    const rows = db()
      .prepare(
        `SELECT file_id FROM favorites WHERE workspace_id = ? AND file_id IN (${placeholders})`,
      )
      .all(workspaceId, ...fileIds) as Array<{ file_id: string }>;
    return new Set(rows.map((r) => r.file_id));
  },
};

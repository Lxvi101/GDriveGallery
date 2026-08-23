import { db } from "@/lib/db/sqlite";
import type { FileDTO, MediaKind, SortDirection, SortKey } from "@/lib/api/types";

/**
 * Drive file repository.
 *
 * Storage shape ↔ wire shape:
 *  - DB stores `mime_type`, `parents` (JSON array), `kind` ('image'|'video'),
 *    timestamps as ISO-8601 text, and integer flags.
 *  - DTO is camelCase with derived URL fields built per request.
 */

export interface FileRow {
  id: string;
  name: string;
  mime_type: string;
  kind: MediaKind;
  size: number | null;
  created_time: string;
  modified_time: string;
  width: number | null;
  height: number | null;
  duration_ms: number | null;
  thumbnail_link: string | null;
  md5: string | null;
  parents: string | null;
  trashed: number;
  indexed_at: number;
}

export type FileUpsert = Omit<FileRow, "indexed_at" | "trashed"> & { trashed?: number };

export interface ListOptions {
  /** Required: every list view runs in the context of a workspace. */
  workspaceId: string;
  cursor?: string;
  limit: number;
  kind?: MediaKind;
  sort: SortKey;
  dir: SortDirection;
  q?: string;
  favoritesOnly?: boolean;
}

export interface ListResult {
  rows: FileRow[];
  total: number;
  nextCursor?: string;
}

const COLUMN_BY_SORT: Record<SortKey, "modified_time" | "created_time" | "name"> = {
  modifiedTime: "modified_time",
  createdTime: "created_time",
  name: "name",
};

function encodeCursor(sortValue: string, id: string): string {
  return Buffer.from(`${sortValue}|${id}`, "utf8").toString("base64url");
}

function decodeCursor(cursor: string): { sortValue: string; id: string } | null {
  try {
    const decoded = Buffer.from(cursor, "base64url").toString("utf8");
    const sep = decoded.indexOf("|");
    if (sep < 0) return null;
    return { sortValue: decoded.slice(0, sep), id: decoded.slice(sep + 1) };
  } catch {
    return null;
  }
}

/**
 * SQL fragments that scope file queries to a workspace.
 *
 * - `WORKSPACE_SCOPE`  — keeps only files whose `parents` intersect the
 *   workspace's scope subtree. For workspaces with `scope_mode = 'all'`,
 *   this evaluates to TRUE (no constraint).
 * - `WORKSPACE_NOT_EXCLUDED` — drops files in any folder the workspace has
 *   excluded.
 * - `WORKSPACE_FAVORITES_ONLY` — keeps only files favorited in the
 *   workspace.
 *
 * All three accept the workspace id as a single positional `?` parameter.
 * The query layer composes them.
 */
const WORKSPACE_SCOPE = `(
  (SELECT scope_mode FROM workspaces WHERE id = ?) = 'all'
  OR EXISTS (
    SELECT 1
    FROM json_each(files.parents) AS p
    JOIN workspace_scope_descendants wsd
      ON wsd.descendant_id = p.value
     AND wsd.workspace_id = (SELECT id FROM workspaces WHERE id = ?)
  )
)`;

const WORKSPACE_NOT_EXCLUDED = `NOT EXISTS (
  SELECT 1
  FROM json_each(files.parents) AS p
  JOIN excluded_descendants ed
    ON ed.descendant_id = p.value
   AND ed.workspace_id = ?
)`;

const WORKSPACE_FAVORITES_ONLY = `EXISTS (
  SELECT 1 FROM favorites
   WHERE favorites.file_id = files.id
     AND favorites.workspace_id = ?
)`;

export const filesRepo = {
  /** Total visible files in the workspace (scope ∩ not-excluded ∩ optional favorites). */
  count(workspaceId: string, opts: { favoritesOnly?: boolean } = {}): number {
    const where: string[] = ["trashed = 0", WORKSPACE_SCOPE, WORKSPACE_NOT_EXCLUDED];
    const params: unknown[] = [workspaceId, workspaceId, workspaceId];
    if (opts.favoritesOnly) {
      where.push(WORKSPACE_FAVORITES_ONLY);
      params.push(workspaceId);
    }
    return (
      db()
        .prepare(`SELECT COUNT(*) AS c FROM files WHERE ${where.join(" AND ")}`)
        .get(...params) as { c: number }
    ).c;
  },

  /** Total rows in the index (used by sync-status / health). */
  rawCount(): number {
    return (
      db().prepare("SELECT COUNT(*) AS c FROM files WHERE trashed = 0").get() as { c: number }
    ).c;
  },

  byId(id: string): FileRow | undefined {
    return db().prepare("SELECT * FROM files WHERE id = ?").get(id) as FileRow | undefined;
  },

  /**
   * Bulk upsert. `indexed_at` is set to NOW automatically.
   * Uses a single transaction so partial failure leaves the DB unchanged.
   */
  upsertMany(files: FileUpsert[]): void {
    if (files.length === 0) return;
    const stmt = db().prepare(`
      INSERT INTO files (
        id, name, mime_type, kind, size, created_time, modified_time,
        width, height, duration_ms, thumbnail_link, md5, parents, trashed, indexed_at
      ) VALUES (
        @id, @name, @mime_type, @kind, @size, @created_time, @modified_time,
        @width, @height, @duration_ms, @thumbnail_link, @md5, @parents, @trashed, @indexed_at
      )
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        mime_type = excluded.mime_type,
        kind = excluded.kind,
        size = excluded.size,
        created_time = excluded.created_time,
        modified_time = excluded.modified_time,
        width = excluded.width,
        height = excluded.height,
        duration_ms = excluded.duration_ms,
        thumbnail_link = excluded.thumbnail_link,
        md5 = excluded.md5,
        parents = excluded.parents,
        trashed = excluded.trashed,
        indexed_at = excluded.indexed_at
    `);
    const now = Date.now();
    const tx = db().transaction((batch: FileUpsert[]) => {
      for (const f of batch) stmt.run({ ...f, trashed: f.trashed ?? 0, indexed_at: now });
    });
    tx(files);
  },

  deleteMany(ids: string[]): void {
    if (ids.length === 0) return;
    const placeholders = ids.map(() => "?").join(",");
    db()
      .prepare(`DELETE FROM files WHERE id IN (${placeholders})`)
      .run(...ids);
  },

  /**
   * Cursor-paginated, filterable, sortable list.
   *
   * Cursors encode `${sortValue}|${id}` so we get a stable total order even
   * when many rows share a `modified_time` value.
   */
  list(opts: ListOptions): ListResult {
    const sortCol = COLUMN_BY_SORT[opts.sort];
    const dir = opts.dir === "asc" ? "ASC" : "DESC";
    const cmp = opts.dir === "asc" ? ">" : "<";

    const where: string[] = ["trashed = 0", WORKSPACE_SCOPE, WORKSPACE_NOT_EXCLUDED];
    const params: unknown[] = [opts.workspaceId, opts.workspaceId, opts.workspaceId];

    if (opts.favoritesOnly) {
      where.push(WORKSPACE_FAVORITES_ONLY);
      params.push(opts.workspaceId);
    }
    if (opts.kind) {
      where.push("kind = ?");
      params.push(opts.kind);
    }
    if (opts.q && opts.q.trim().length > 0) {
      where.push("name LIKE ? COLLATE NOCASE");
      params.push(`%${opts.q.trim()}%`);
    }

    const baseWhere = where.join(" AND ");

    // Total respects filters but ignores cursor (gives the user a real "X items" feel)
    const total = (
      db()
        .prepare(`SELECT COUNT(*) AS c FROM files WHERE ${baseWhere}`)
        .get(...params) as { c: number }
    ).c;

    let cursorClause = "";
    const cursorParams: unknown[] = [];
    if (opts.cursor) {
      const decoded = decodeCursor(opts.cursor);
      if (decoded) {
        // (sortVal, id) tuple comparison via boolean expression
        cursorClause = `AND (${sortCol} ${cmp} ? OR (${sortCol} = ? AND id ${cmp} ?))`;
        cursorParams.push(decoded.sortValue, decoded.sortValue, decoded.id);
      }
    }

    const limit = Math.max(1, Math.min(opts.limit, 200));
    const rows = db()
      .prepare(
        `SELECT * FROM files
         WHERE ${baseWhere} ${cursorClause}
         ORDER BY ${sortCol} ${dir}, id ${dir}
         LIMIT ?`,
      )
      .all(...params, ...cursorParams, limit + 1) as FileRow[];

    let nextCursor: string | undefined;
    let returned = rows;
    if (rows.length > limit) {
      returned = rows.slice(0, limit);
      const last = returned[returned.length - 1]!;
      const sortVal = (last as unknown as Record<string, unknown>)[sortCol];
      nextCursor = encodeCursor(String(sortVal), last.id);
    }

    return { rows: returned, total, nextCursor };
  },

  /** Stream every file row (used by full sync to detect deletions). */
  allIds(): Set<string> {
    const rows = db().prepare("SELECT id FROM files").all() as Array<{ id: string }>;
    return new Set(rows.map((r) => r.id));
  },

  clear(): void {
    db().prepare("DELETE FROM files").run();
  },
};

/** Map a DB row to the public DTO. `isFavorite` is opt-in (caller-supplied). */
export function rowToDto(row: FileRow, opts: { isFavorite?: boolean } = {}): FileDTO {
  return {
    id: row.id,
    name: row.name,
    kind: row.kind,
    mimeType: row.mime_type,
    size: row.size,
    createdTime: row.created_time,
    modifiedTime: row.modified_time,
    width: row.width,
    height: row.height,
    durationMs: row.duration_ms,
    parents: parseParents(row.parents),
    isFavorite: opts.isFavorite ?? false,
    thumbUrl: `/api/thumb/${encodeURIComponent(row.id)}`,
    mediaUrl: `/api/media/${encodeURIComponent(row.id)}`,
    downloadUrl: `/api/download/${encodeURIComponent(row.id)}`,
  };
}

function parseParents(json: string | null): string[] {
  if (!json) return [];
  try {
    const arr = JSON.parse(json) as unknown;
    if (Array.isArray(arr)) return arr.filter((v): v is string => typeof v === "string");
    return [];
  } catch {
    return [];
  }
}

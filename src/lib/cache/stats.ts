import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";

import { db } from "@/lib/db/sqlite";
import { paths } from "@/lib/config/paths";
import { logger } from "@/lib/log/logger";
import type { CacheStats } from "@/lib/api/types";

const log = () => logger().child({ component: "cache-stats" });

export function getCacheStats(): CacheStats {
  const perSize = db()
    .prepare(
      `SELECT size, COUNT(*) AS entries, COALESCE(SUM(bytes), 0) AS bytes
       FROM thumb_cache GROUP BY size ORDER BY size`,
    )
    .all() as Array<{ size: number; entries: number; bytes: number }>;

  const totalEntries = perSize.reduce((acc, r) => acc + r.entries, 0);
  const totalBytes = perSize.reduce((acc, r) => acc + r.bytes, 0);

  // Best-effort directory size (mostly matches totalBytes from DB; differences
  // happen when on-disk files were manually deleted).
  let diskBytes = 0;
  try {
    if (fs.existsSync(paths.thumbsDir)) {
      const entries = fs.readdirSync(paths.thumbsDir);
      for (const name of entries) {
        try {
          diskBytes += fs.statSync(path.join(paths.thumbsDir, name)).size;
        } catch {
          /* file vanished; ignore */
        }
      }
    }
  } catch (err) {
    log().warn({ err }, "could not compute on-disk cache size");
  }

  return { totalEntries, totalBytes, perSize, diskBytes };
}

/**
 * Wipe every cached thumbnail (DB index + on-disk files). Returns counts of
 * what was removed for reporting.
 */
export async function clearCache(): Promise<{ entriesRemoved: number; bytesRemoved: number }> {
  const before = getCacheStats();
  db().prepare("DELETE FROM thumb_cache").run();

  if (fs.existsSync(paths.thumbsDir)) {
    const entries = await fsp.readdir(paths.thumbsDir);
    await Promise.all(
      entries.map((name) =>
        fsp.unlink(path.join(paths.thumbsDir, name)).catch(() => {
          /* ignore */
        }),
      ),
    );
  }
  return { entriesRemoved: before.totalEntries, bytesRemoved: before.totalBytes };
}

/**
 * Drop only cached thumbnails for files no longer in the index. Useful when
 * the user has deleted things from Drive and wants to reclaim disk.
 */
export async function clearOrphans(): Promise<{ entriesRemoved: number; bytesRemoved: number }> {
  const orphans = db()
    .prepare(
      `SELECT t.file_id, t.size, t.bytes
       FROM thumb_cache t
       LEFT JOIN files f ON f.id = t.file_id
       WHERE f.id IS NULL`,
    )
    .all() as Array<{ file_id: string; size: number; bytes: number }>;

  let bytes = 0;
  for (const o of orphans) {
    bytes += o.bytes;
    db()
      .prepare("DELETE FROM thumb_cache WHERE file_id = ? AND size = ?")
      .run(o.file_id, o.size);
    const file = path.join(paths.thumbsDir, `${o.file_id}_${o.size}.webp`);
    try {
      await fsp.unlink(file);
    } catch {
      /* already gone */
    }
  }

  return { entriesRemoved: orphans.length, bytesRemoved: bytes };
}

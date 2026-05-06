import { drive, driveRun } from "@/lib/drive/client";
import { withRetry } from "@/lib/drive/retry";
import { CHANGES_LIST_FIELDS, classifyKind, driveFileToUpsert } from "@/lib/drive/types";
import { filesRepo, rowToDto } from "@/lib/db/repositories/files";
import { syncStateRepo } from "@/lib/db/repositories/sync-state";
import { workspacesRepo } from "@/lib/db/repositories/workspaces";
import { eventBus } from "@/lib/events/bus";
import { enqueueWarm } from "@/lib/cache/thumb-warmer";
import { logger } from "@/lib/log/logger";

import { resolveAndCacheWorkspaceScopes } from "./scope";

/**
 * Incremental sync: drain Drive's Changes feed since `pageToken`.
 *
 * Idempotent — Google may surface a single change multiple times across
 * pages; SQLite's `INSERT … ON CONFLICT … UPDATE` makes that harmless.
 *
 * Returns the number of upserts and deletes applied.
 */
export async function runIncrementalSync(signal?: AbortSignal): Promise<{
  upserts: number;
  deletes: number;
  pageTokenAdvanced: boolean;
}> {
  const log = logger().child({ component: "incremental-sync" });
  if (workspacesRepo.count() === 0) return { upserts: 0, deletes: 0, pageTokenAdvanced: false };

  const startToken = syncStateRepo.getPageToken();
  if (!startToken) {
    log.warn("no pageToken; skipping incremental (full sync needs to run first)");
    return { upserts: 0, deletes: 0, pageTokenAdvanced: false };
  }

  const d = await drive();
  let pageToken: string | undefined = startToken;
  let upserts = 0;
  let deletes = 0;
  const upsertedIds: string[] = [];
  const deletedIds: string[] = [];

  // Pre-resolve the union of all workspace scopes once per tick. The
  // resolver also refreshes each workspace's cached descendants table,
  // so the runtime query layer stays in sync with Drive moves/renames.
  const unioned = await resolveAndCacheWorkspaceScopes(signal);
  const scopeFolders = unioned.allDrive ? null : unioned.folderIds;

  while (pageToken) {
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");

    const res = await driveRun(() =>
      withRetry(
        () =>
          d.changes.list({
            pageToken,
            fields: CHANGES_LIST_FIELDS,
            pageSize: 1000,
            includeRemoved: true,
            spaces: "drive",
            includeItemsFromAllDrives: false,
            supportsAllDrives: false,
          }),
        { op: "changes.list", signal },
      ),
    );

    const changes = res.data.changes ?? [];
    for (const c of changes) {
      const fileId = c.fileId;
      if (!fileId) continue;

      // 1) Removed (file gone or no longer accessible)
      if (c.removed) {
        if (filesRepo.byId(fileId)) {
          filesRepo.deleteMany([fileId]);
          deletes++;
          deletedIds.push(fileId);
        }
        continue;
      }

      const file = c.file;
      if (!file) continue;

      // 2) Trashed (still listed in changes, but should not appear in gallery)
      if (file.trashed) {
        if (filesRepo.byId(fileId)) {
          filesRepo.deleteMany([fileId]);
          deletes++;
          deletedIds.push(fileId);
        }
        continue;
      }

      // 3) Non-media changes (folders, docs, etc.) — skip
      if (!classifyKind(file.mimeType, file.name)) continue;

      // 4) Folder-scope filter
      if (scopeFolders) {
        const parents = file.parents ?? [];
        if (!parents.some((p) => scopeFolders.has(p))) continue;
      }

      const upsert = driveFileToUpsert(file);
      if (!upsert) continue;
      filesRepo.upsertMany([upsert]);
      upserts++;
      upsertedIds.push(upsert.id);
    }

    if (res.data.nextPageToken) {
      pageToken = res.data.nextPageToken;
      continue;
    }
    if (res.data.newStartPageToken) {
      syncStateRepo.setPageToken(res.data.newStartPageToken);
    }
    pageToken = undefined;
  }

  syncStateRepo.setLastIncrementalAt(new Date().toISOString());
  syncStateRepo.setLastError(null);

  if (deletedIds.length > 0) {
    eventBus.emit({ type: "delete", ids: deletedIds });
  }
  if (upsertedIds.length > 0) {
    const dtos = upsertedIds
      .map((id) => filesRepo.byId(id))
      .filter((r): r is NonNullable<typeof r> => r != null)
      .map((r) => rowToDto(r));
    if (dtos.length > 0) eventBus.emit({ type: "upsert", files: dtos });
    // Background-warm so the new tiles are instantly viewable.
    enqueueWarm(upsertedIds);
  }

  if (upserts > 0 || deletes > 0) {
    log.info({ upserts, deletes }, "incremental sync applied");
  }

  return { upserts, deletes, pageTokenAdvanced: pageToken !== startToken };
}

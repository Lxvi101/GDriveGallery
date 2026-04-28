import { drive, driveRun } from "@/lib/drive/client";
import { withRetry } from "@/lib/drive/retry";
import { FILE_LIST_FIELDS, MEDIA_QUERY, driveFileToUpsert } from "@/lib/drive/types";
import { expandFolderSubtree } from "@/lib/drive/folders";
import { filesRepo, type FileUpsert } from "@/lib/db/repositories/files";
import { syncStateRepo } from "@/lib/db/repositories/sync-state";
import { settingsRepo, type ScopeConfig } from "@/lib/db/repositories/settings";
import { eventBus } from "@/lib/events/bus";
import { rowToDto } from "@/lib/db/repositories/files";
import { enqueueWarm } from "@/lib/cache/thumb-warmer";
import { logger } from "@/lib/log/logger";

/**
 * Full sync.
 *
 * Walks every image/video in scope, upserts into the local index, and
 * detects deletions (rows we have that Drive no longer reports).
 *
 * On completion, also captures a fresh `startPageToken` so the incremental
 * loop has a baseline.
 */
export async function runFullSync(signal?: AbortSignal): Promise<{ upserts: number; deletes: number }> {
  const log = logger().child({ component: "full-sync" });
  const scope = settingsRepo.getScope();
  if (!scope) {
    log.warn("no scope configured; skipping full sync");
    return { upserts: 0, deletes: 0 };
  }

  log.info({ scope: scope.mode, folderId: scope.folderId }, "starting full sync");
  const start = Date.now();

  // Capture the page token EARLY so any changes happening during the full
  // sync are picked up by the next incremental tick.
  const d = await drive();
  const startTokenRes = await driveRun(() =>
    withRetry(() => d.changes.getStartPageToken(), { op: "changes.getStartPageToken" }),
  );
  const startPageToken = startTokenRes.data.startPageToken ?? null;

  const folderIds = await scopeFolderIds(scope, signal);
  const queryParts = [MEDIA_QUERY, "trashed = false"];
  // For folder-scoped sync we don't filter in the query (Drive's `in parents`
  // is single-level and we'd need an OR-chain that explodes); we filter
  // post-hoc using the resolved folder set instead.
  const q = queryParts.join(" and ");

  const seenIds = new Set<string>();
  const before = filesRepo.allIds();
  let pageToken: string | undefined;
  let upserts = 0;
  const upsertedDtoBatch: FileUpsert[] = [];

  do {
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");

    const res = await driveRun(() =>
      withRetry(
        () =>
          d.files.list({
            q,
            fields: FILE_LIST_FIELDS,
            pageSize: 1000,
            pageToken,
            spaces: "drive",
            includeItemsFromAllDrives: false,
            supportsAllDrives: false,
            orderBy: "modifiedTime desc",
          }),
        { op: "files.list", signal },
      ),
    );

    const batch: FileUpsert[] = [];
    for (const file of res.data.files ?? []) {
      const upsert = driveFileToUpsert(file);
      if (!upsert) continue;
      if (folderIds && !rowInScope(upsert.parents, folderIds)) continue;
      seenIds.add(upsert.id);
      batch.push(upsert);
    }

    if (batch.length > 0) {
      filesRepo.upsertMany(batch);
      upserts += batch.length;
      upsertedDtoBatch.push(...batch);
    }

    pageToken = res.data.nextPageToken ?? undefined;
    log.debug({ pageHas: batch.length, runningTotal: upserts }, "page processed");
  } while (pageToken);

  // Deletions: anything we had before that we did NOT see this pass.
  const toDelete: string[] = [];
  for (const id of before) if (!seenIds.has(id)) toDelete.push(id);
  if (toDelete.length > 0) {
    filesRepo.deleteMany(toDelete);
    eventBus.emit({ type: "delete", ids: toDelete });
  }

  // Persist sync metadata
  if (startPageToken) syncStateRepo.setPageToken(startPageToken);
  syncStateRepo.setLastFullSyncAt(new Date().toISOString());
  syncStateRepo.setLastError(null);

  // Emit a single coalesced "upsert" so the UI can stitch new tiles in.
  if (upsertedDtoBatch.length > 0) {
    const dtos = upsertedDtoBatch.map((u) => {
      const row = filesRepo.byId(u.id);
      return row ? rowToDto(row) : null;
    });
    const filtered = dtos.filter((d): d is NonNullable<typeof d> => d !== null);
    if (filtered.length > 0) eventBus.emit({ type: "upsert", files: filtered });
    // Pre-warm the thumbs for these files in the background so the user
    // never sees an unrendered tile.
    enqueueWarm(upsertedDtoBatch.map((u) => u.id));
  }

  const durMs = Date.now() - start;
  log.info({ upserts, deletes: toDelete.length, durMs }, "full sync complete");
  return { upserts, deletes: toDelete.length };
}

async function scopeFolderIds(scope: ScopeConfig, signal?: AbortSignal): Promise<Set<string> | null> {
  if (scope.mode === "all") return null;
  if (!scope.folderId) return null;
  return expandFolderSubtree(scope.folderId, signal);
}

function rowInScope(parentsJson: string | null, folderIds: Set<string>): boolean {
  if (!parentsJson) return false;
  try {
    const arr = JSON.parse(parentsJson) as string[];
    return arr.some((p) => folderIds.has(p));
  } catch {
    return false;
  }
}

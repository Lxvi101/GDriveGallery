import { z } from "zod";

import type { ExcludedFolderDTO } from "@/lib/api/types";
import { exclusionsRepo } from "@/lib/db/repositories/exclusions";
import { expandFolderSubtree, getFolderName } from "@/lib/drive/folders";
import { eventBus } from "@/lib/events/bus";
import { jsonOk, withRoute } from "@/lib/api/withRoute";
import { BadRequestError } from "@/lib/errors";
import { logger } from "@/lib/log/logger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PostBody = z.object({
  folderId: z.string().min(1),
  /** Optional override; we'll resolve via Drive if absent. */
  folderName: z.string().min(1).optional(),
});

/**
 * GET /api/exclusions
 *
 * Returns the full exclusion list, with hidden-file counts so the UI can
 * say "📁 Screenshots — 1,247 files hidden".
 */
export const GET = withRoute(async () => {
  const list: ExcludedFolderDTO[] = exclusionsRepo.list().map((e) => ({
    id: e.folder_id,
    name: e.folder_name,
    addedAt: new Date(e.added_at).toISOString(),
    hiddenFileCount: exclusionsRepo.hiddenFileCount(e.folder_id),
  }));
  return jsonOk({ items: list });
});

/**
 * POST /api/exclusions  { folderId, folderName? }
 *
 * Excludes a folder. We immediately:
 *   1. Resolve the display name (if not provided)
 *   2. BFS the descendants via Drive's `in parents` queries
 *   3. Persist (folder + descendants) atomically
 *   4. Push a `sync` event so any open browser refreshes its file list
 */
export const POST = withRoute(async (req) => {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    throw new BadRequestError("Body must be JSON");
  }
  const parsed = PostBody.safeParse(body);
  if (!parsed.success) throw new BadRequestError("Invalid body", { issues: parsed.error.issues });

  const { folderId, folderName } = parsed.data;

  const log = logger().child({ component: "exclusions", folderId });
  log.info("adding exclusion");

  const resolvedName = folderName ?? (await getFolderName(folderId)) ?? folderId;
  exclusionsRepo.upsert(folderId, resolvedName);

  // Compute & persist descendants. We do this AFTER upserting so that even if
  // BFS fails partway, the exclusion at least covers its own root.
  exclusionsRepo.setDescendants(folderId, [folderId]);
  try {
    const descendants = await expandFolderSubtree(folderId);
    exclusionsRepo.setDescendants(folderId, descendants);
    log.info({ descendants: descendants.size }, "exclusion descendants resolved");
  } catch (err) {
    log.error({ err }, "failed to expand subtree; root-only exclusion will be applied");
  }

  // Tell every connected browser to drop its cached file pages so the
  // next render reflects the new exclusion.
  eventBus.emit({ type: "invalidate", scope: "all" });

  return jsonOk({ ok: true, hiddenFileCount: exclusionsRepo.hiddenFileCount(folderId) });
});

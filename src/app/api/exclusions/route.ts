import { z } from "zod";

import type { ExcludedFolderDTO } from "@/lib/api/types";
import { exclusionsRepo } from "@/lib/db/repositories/exclusions";
import { expandFolderSubtree, getFolderName } from "@/lib/drive/folders";
import { eventBus } from "@/lib/events/bus";
import { getActiveWorkspace } from "@/lib/workspaces/active";
import { jsonOk, withRoute } from "@/lib/api/withRoute";
import { AuthRequiredError, BadRequestError } from "@/lib/errors";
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
 * Returns the active workspace's exclusion list with hidden-file counts so
 * the sidebar can say "📁 Screenshots — 1,247 files hidden".
 */
export const GET = withRoute(async () => {
  const ws = getActiveWorkspace();
  if (!ws) throw new AuthRequiredError();
  const list: ExcludedFolderDTO[] = exclusionsRepo.list(ws.id).map((e) => ({
    id: e.folder_id,
    name: e.folder_name,
    addedAt: new Date(e.added_at).toISOString(),
    hiddenFileCount: exclusionsRepo.hiddenFileCount(ws.id, e.folder_id),
  }));
  return jsonOk({ items: list });
});

/**
 * POST /api/exclusions  { folderId, folderName? }
 *
 * Excludes a folder in the ACTIVE workspace.
 */
export const POST = withRoute(async (req) => {
  const ws = getActiveWorkspace();
  if (!ws) throw new AuthRequiredError();

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    throw new BadRequestError("Body must be JSON");
  }
  const parsed = PostBody.safeParse(body);
  if (!parsed.success) throw new BadRequestError("Invalid body", { issues: parsed.error.issues });

  const { folderId, folderName } = parsed.data;
  const log = logger().child({ component: "exclusions", workspaceId: ws.id, folderId });
  log.info("adding exclusion");

  const resolvedName = folderName ?? (await getFolderName(folderId)) ?? folderId;
  exclusionsRepo.upsert(ws.id, folderId, resolvedName);

  // Compute & persist descendants. Best-effort: if the BFS fails partway,
  // the exclusion still covers its own root.
  exclusionsRepo.setDescendants(ws.id, folderId, [folderId]);
  try {
    const descendants = await expandFolderSubtree(folderId);
    exclusionsRepo.setDescendants(ws.id, folderId, descendants);
    log.info({ descendants: descendants.size }, "exclusion descendants resolved");
  } catch (err) {
    log.error({ err }, "failed to expand subtree; root-only exclusion will be applied");
  }

  eventBus.emit({ type: "invalidate", scope: "all" });
  return jsonOk({ ok: true, hiddenFileCount: exclusionsRepo.hiddenFileCount(ws.id, folderId) });
});

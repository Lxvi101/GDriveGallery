import { z } from "zod";

import { settingsRepo } from "@/lib/db/repositories/settings";
import { workspacesRepo } from "@/lib/db/repositories/workspaces";
import { workspaceToDto } from "@/lib/workspaces/dto";
import { getFolderName } from "@/lib/drive/folders";
import { resolveAndCacheOne } from "@/lib/sync/scope";
import { triggerSync } from "@/lib/sync/worker";
import { eventBus } from "@/lib/events/bus";
import { jsonOk, withRoute } from "@/lib/api/withRoute";
import { BadRequestError } from "@/lib/errors";
import { logger } from "@/lib/log/logger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/workspaces — list every configured workspace. */
export const GET = withRoute(async () => {
  const activeId = settingsRepo.getActiveWorkspaceId();
  return jsonOk({
    items: workspacesRepo.list().map((w) => workspaceToDto(w, activeId)),
    activeId: activeId ?? null,
  });
});

const CreateBody = z.object({
  name: z.string().trim().min(1).max(80),
  scope: z.discriminatedUnion("mode", [
    z.object({ mode: z.literal("all") }),
    z.object({
      mode: z.literal("folder"),
      folderId: z.string().min(1),
      folderName: z.string().optional(),
    }),
  ]),
  /** Whether to switch to this workspace right after creation. */
  activate: z.boolean().default(true),
});

/**
 * POST /api/workspaces — create a new workspace.
 *
 * Side effects:
 *   - Workspace is persisted with a generated id
 *   - Optionally marked as active
 *   - Background full-sync kicked so files are indexed for it
 *     (incremental ticks would also pick them up eventually, but this
 *     way the first paint after creation isn't empty)
 */
export const POST = withRoute(async (req) => {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    throw new BadRequestError("Body must be JSON");
  }
  const parsed = CreateBody.safeParse(body);
  if (!parsed.success) throw new BadRequestError("Invalid body", { issues: parsed.error.issues });

  const data = parsed.data;
  const folderName =
    data.scope.mode === "folder"
      ? (data.scope.folderName ?? (await getFolderName(data.scope.folderId)) ?? data.scope.folderId)
      : undefined;

  const created = workspacesRepo.create({
    name: data.name,
    scope:
      data.scope.mode === "all"
        ? { mode: "all" }
        : { mode: "folder", folderId: data.scope.folderId, folderName },
  });

  if (data.activate) settingsRepo.setActiveWorkspaceId(created.id);

  // Synchronously BFS the new workspace's scope and cache its descendants
  // BEFORE we invalidate. Otherwise the client refetches `/api/files`
  // against an empty `workspace_scope_descendants` table and the gallery
  // shows zero items even though files for this scope are already in the
  // global index. ~100-500ms for typical folder trees.
  try {
    await resolveAndCacheOne(created);
  } catch (err) {
    logger()
      .child({ component: "workspaces", workspaceId: created.id })
      .warn({ err }, "could not pre-resolve scope; will be retried on next sync tick");
  }

  // Background full sync to pick up files that exist in this workspace's
  // scope but not yet in the global index (e.g. brand-new folders no other
  // workspace has covered).
  void triggerSync("full").catch((err) =>
    logger().child({ component: "workspaces" }).error({ err }, "post-create sync failed"),
  );

  eventBus.emit({ type: "invalidate", scope: "all" });

  return jsonOk(workspaceToDto(created, settingsRepo.getActiveWorkspaceId()), { status: 201 });
});

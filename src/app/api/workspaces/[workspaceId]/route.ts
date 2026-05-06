import { z } from "zod";

import { settingsRepo } from "@/lib/db/repositories/settings";
import { workspacesRepo } from "@/lib/db/repositories/workspaces";
import { workspaceToDto } from "@/lib/workspaces/dto";
import { getFolderName } from "@/lib/drive/folders";
import { resolveAndCacheOne } from "@/lib/sync/scope";
import { triggerSync } from "@/lib/sync/worker";
import { eventBus } from "@/lib/events/bus";
import { jsonOk, withRoute } from "@/lib/api/withRoute";
import { BadRequestError, NotFoundError } from "@/lib/errors";
import { logger } from "@/lib/log/logger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PatchBody = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  scope: z
    .discriminatedUnion("mode", [
      z.object({ mode: z.literal("all") }),
      z.object({
        mode: z.literal("folder"),
        folderId: z.string().min(1),
        folderName: z.string().optional(),
      }),
    ])
    .optional(),
});

/** GET /api/workspaces/[id] — single workspace DTO. */
export const GET = withRoute<{ workspaceId: string }>(async (_req, ctx) => {
  const { workspaceId } = await ctx.params;
  const ws = workspacesRepo.byId(workspaceId);
  if (!ws) throw new NotFoundError(`Workspace not found: ${workspaceId}`);
  return jsonOk(workspaceToDto(ws, settingsRepo.getActiveWorkspaceId()));
});

/** PATCH /api/workspaces/[id] — rename or change scope. */
export const PATCH = withRoute<{ workspaceId: string }>(async (req, ctx) => {
  const { workspaceId } = await ctx.params;
  const ws = workspacesRepo.byId(workspaceId);
  if (!ws) throw new NotFoundError(`Workspace not found: ${workspaceId}`);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    throw new BadRequestError("Body must be JSON");
  }
  const parsed = PatchBody.safeParse(body);
  if (!parsed.success) throw new BadRequestError("Invalid body", { issues: parsed.error.issues });

  const update: Parameters<typeof workspacesRepo.update>[1] = {};
  if (parsed.data.name !== undefined) update.name = parsed.data.name;
  if (parsed.data.scope) {
    if (parsed.data.scope.mode === "all") {
      update.scope = { mode: "all" };
    } else {
      const folderName =
        parsed.data.scope.folderName ??
        (await getFolderName(parsed.data.scope.folderId)) ??
        parsed.data.scope.folderId;
      update.scope = {
        mode: "folder",
        folderId: parsed.data.scope.folderId,
        folderName,
      };
    }
  }

  const updated = workspacesRepo.update(workspaceId, update);

  if (parsed.data.scope) {
    // Synchronously refresh the descendant cache for THIS workspace before
    // emitting invalidate, so the gallery doesn't briefly show 0 items
    // against a stale scope. See POST /api/workspaces for context.
    try {
      await resolveAndCacheOne(updated);
    } catch (err) {
      logger()
        .child({ component: "workspaces", workspaceId })
        .warn({ err }, "could not pre-resolve scope after update");
    }
    // Background full sync for any new files outside the existing union.
    void triggerSync("full").catch((err) =>
      logger().child({ component: "workspaces" }).error({ err }, "post-update sync failed"),
    );
  }
  eventBus.emit({ type: "invalidate", scope: "all" });
  return jsonOk(workspaceToDto(updated, settingsRepo.getActiveWorkspaceId()));
});

/**
 * DELETE /api/workspaces/[id] — remove a workspace.
 *
 * If the deleted workspace was the active one, falls back to whichever is
 * left (or null if none). Refuses to delete the LAST workspace; users have
 * to re-run setup if they want to start over.
 */
export const DELETE = withRoute<{ workspaceId: string }>(async (_req, ctx) => {
  const { workspaceId } = await ctx.params;
  const ws = workspacesRepo.byId(workspaceId);
  if (!ws) throw new NotFoundError(`Workspace not found: ${workspaceId}`);

  if (workspacesRepo.count() <= 1) {
    throw new BadRequestError("Cannot delete your last workspace");
  }

  const wasActive = settingsRepo.getActiveWorkspaceId() === workspaceId;
  workspacesRepo.remove(workspaceId);

  if (wasActive) {
    const next = workspacesRepo.list()[0];
    settingsRepo.setActiveWorkspaceId(next?.id ?? null);
  }
  eventBus.emit({ type: "invalidate", scope: "all" });
  return jsonOk({ ok: true });
});

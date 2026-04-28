import { settingsRepo } from "@/lib/db/repositories/settings";
import { workspacesRepo } from "@/lib/db/repositories/workspaces";
import { workspaceToDto } from "@/lib/workspaces/dto";
import { eventBus } from "@/lib/events/bus";
import { jsonOk, withRoute } from "@/lib/api/withRoute";
import { NotFoundError } from "@/lib/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/workspaces/[id]/activate — switch the active workspace.
 *
 * Pushes an `invalidate` SSE event so any open tab refreshes the gallery
 * to reflect the new workspace's filters. No re-sync needed because files
 * are already global.
 */
export const POST = withRoute<{ workspaceId: string }>(async (_req, ctx) => {
  const { workspaceId } = await ctx.params;
  const ws = workspacesRepo.byId(workspaceId);
  if (!ws) throw new NotFoundError(`Workspace not found: ${workspaceId}`);

  settingsRepo.setActiveWorkspaceId(workspaceId);
  eventBus.emit({ type: "invalidate", scope: "all" });
  return jsonOk(workspaceToDto(ws, workspaceId));
});

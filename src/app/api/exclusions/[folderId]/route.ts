import { exclusionsRepo } from "@/lib/db/repositories/exclusions";
import { eventBus } from "@/lib/events/bus";
import { getActiveWorkspace } from "@/lib/workspaces/active";
import { jsonOk, withRoute } from "@/lib/api/withRoute";
import { AuthRequiredError, NotFoundError } from "@/lib/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const DELETE = withRoute<{ folderId: string }>(async (_req, ctx) => {
  const ws = getActiveWorkspace();
  if (!ws) throw new AuthRequiredError();
  const { folderId } = await ctx.params;
  if (!exclusionsRepo.exists(ws.id, folderId)) {
    throw new NotFoundError(`No exclusion for folder ${folderId} in workspace ${ws.id}`);
  }
  exclusionsRepo.remove(ws.id, folderId);
  eventBus.emit({ type: "invalidate", scope: "all" });
  return jsonOk({ ok: true });
});

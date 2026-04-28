import { exclusionsRepo } from "@/lib/db/repositories/exclusions";
import { eventBus } from "@/lib/events/bus";
import { jsonOk, withRoute } from "@/lib/api/withRoute";
import { NotFoundError } from "@/lib/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * DELETE /api/exclusions/[folderId]
 *
 * Removes an exclusion. The cascading FK on `excluded_descendants` cleans up
 * the resolved descendant set in the same transaction.
 */
export const DELETE = withRoute<{ folderId: string }>(async (_req, ctx) => {
  const { folderId } = await ctx.params;
  if (!exclusionsRepo.exists(folderId)) {
    throw new NotFoundError(`No exclusion for folder ${folderId}`);
  }
  exclusionsRepo.remove(folderId);
  eventBus.emit({ type: "invalidate", scope: "all" });
  return jsonOk({ ok: true });
});

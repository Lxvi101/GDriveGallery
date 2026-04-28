import { favoritesRepo } from "@/lib/db/repositories/favorites";
import { filesRepo } from "@/lib/db/repositories/files";
import { eventBus } from "@/lib/events/bus";
import { getActiveWorkspace } from "@/lib/workspaces/active";
import { jsonOk, withRoute } from "@/lib/api/withRoute";
import { AuthRequiredError, NotFoundError } from "@/lib/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/favorites/[fileId] — favorite this file in the active workspace. */
export const POST = withRoute<{ fileId: string }>(async (_req, ctx) => {
  const ws = getActiveWorkspace();
  if (!ws) throw new AuthRequiredError();
  const { fileId } = await ctx.params;
  if (!filesRepo.byId(fileId)) throw new NotFoundError(`No such file: ${fileId}`);
  favoritesRepo.add(ws.id, fileId);
  eventBus.emit({ type: "invalidate", scope: "files" });
  return jsonOk({ ok: true, isFavorite: true });
});

/** DELETE /api/favorites/[fileId] — unfavorite. */
export const DELETE = withRoute<{ fileId: string }>(async (_req, ctx) => {
  const ws = getActiveWorkspace();
  if (!ws) throw new AuthRequiredError();
  const { fileId } = await ctx.params;
  favoritesRepo.remove(ws.id, fileId);
  eventBus.emit({ type: "invalidate", scope: "files" });
  return jsonOk({ ok: true, isFavorite: false });
});

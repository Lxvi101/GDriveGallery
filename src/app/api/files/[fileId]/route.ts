import { favoritesRepo } from "@/lib/db/repositories/favorites";
import { filesRepo, rowToDto } from "@/lib/db/repositories/files";
import { getActiveWorkspace } from "@/lib/workspaces/active";
import { NotFoundError } from "@/lib/errors";
import { jsonOk, withRoute } from "@/lib/api/withRoute";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = withRoute<{ fileId: string }>(async (_req, ctx) => {
  const { fileId } = await ctx.params;
  const row = filesRepo.byId(fileId);
  if (!row) throw new NotFoundError(`No such file: ${fileId}`);
  const ws = getActiveWorkspace();
  const isFavorite = ws ? favoritesRepo.isFavorite(ws.id, row.id) : false;
  return jsonOk(rowToDto(row, { isFavorite }));
});

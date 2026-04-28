import { getFolderName } from "@/lib/drive/folders";
import { NotFoundError } from "@/lib/errors";
import { jsonOk, withRoute } from "@/lib/api/withRoute";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/drive/folder/[folderId]
 *
 * Resolve a folder id to its display name. Lightweight wrapper used by the
 * "Hide containing folder" tile action so the user sees what they're about
 * to exclude.
 */
export const GET = withRoute<{ folderId: string }>(async (_req, ctx) => {
  const { folderId } = await ctx.params;
  const name = await getFolderName(folderId);
  if (!name) throw new NotFoundError(`Folder not found: ${folderId}`);
  return jsonOk({ id: folderId, name });
});

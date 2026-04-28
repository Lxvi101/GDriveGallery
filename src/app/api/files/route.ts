import { z } from "zod";

import { favoritesRepo } from "@/lib/db/repositories/favorites";
import { filesRepo, rowToDto } from "@/lib/db/repositories/files";
import type { FilesPage } from "@/lib/api/types";
import { getActiveWorkspace } from "@/lib/workspaces/active";
import { jsonOk, withRoute } from "@/lib/api/withRoute";
import { AuthRequiredError } from "@/lib/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const QuerySchema = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(60),
  kind: z.enum(["image", "video"]).optional(),
  sort: z.enum(["modifiedTime", "createdTime", "name"]).default("modifiedTime"),
  dir: z.enum(["asc", "desc"]).default("desc"),
  q: z.string().trim().min(1).max(200).optional(),
  favoritesOnly: z.coerce.boolean().default(false),
});

/**
 * GET /api/files — paginated, filterable, sortable list of media items
 *                  scoped to the ACTIVE workspace.
 *
 * Each returned item is enriched with `isFavorite` for the active workspace
 * so the tile UI doesn't need a second round-trip.
 */
export const GET = withRoute(async (req) => {
  const ws = getActiveWorkspace();
  if (!ws) throw new AuthRequiredError("No active workspace; finish setup first");

  const url = new URL(req.url);
  const parsed = QuerySchema.parse(Object.fromEntries(url.searchParams));

  const result = filesRepo.list({ ...parsed, workspaceId: ws.id });

  const ids = result.rows.map((r) => r.id);
  const favSet = favoritesRepo.whichAreFavorites(ws.id, ids);

  const page: FilesPage = {
    items: result.rows.map((r) => rowToDto(r, { isFavorite: favSet.has(r.id) })),
    nextCursor: result.nextCursor,
    total: result.total,
  };
  return jsonOk(page);
});

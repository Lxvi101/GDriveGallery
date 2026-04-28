import { z } from "zod";

import { filesRepo, rowToDto } from "@/lib/db/repositories/files";
import type { FilesPage } from "@/lib/api/types";
import { jsonOk, withRoute } from "@/lib/api/withRoute";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const QuerySchema = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(60),
  kind: z.enum(["image", "video"]).optional(),
  sort: z.enum(["modifiedTime", "createdTime", "name"]).default("modifiedTime"),
  dir: z.enum(["asc", "desc"]).default("desc"),
  q: z.string().trim().min(1).max(200).optional(),
});

/**
 * GET /api/files — paginated, filterable, sortable list of media items.
 *
 * The client uses this with `useInfiniteQuery`. The first page is also
 * pre-fetched server-side to give an instant first paint.
 */
export const GET = withRoute(async (req) => {
  const url = new URL(req.url);
  const parsed = QuerySchema.parse(Object.fromEntries(url.searchParams));

  const result = filesRepo.list(parsed);
  const page: FilesPage = {
    items: result.rows.map(rowToDto),
    nextCursor: result.nextCursor,
    total: result.total,
  };
  return jsonOk(page);
});

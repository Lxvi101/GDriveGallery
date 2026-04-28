import { z } from "zod";

import { getAncestorChain } from "@/lib/drive/folders";
import { jsonOk, withRoute } from "@/lib/api/withRoute";
import { BadRequestError } from "@/lib/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const QuerySchema = z.object({
  max: z.coerce.number().int().min(0).max(8).default(3),
});

/**
 * GET /api/drive/folder/[folderId]/ancestors?max=3
 *
 * Returns the folder + up to N ancestors, ordered from oldest (closest to
 * the Drive root) to the start folder itself. The popover uses this to let
 * the user exclude any level above the file's immediate parent.
 */
export const GET = withRoute<{ folderId: string }>(async (req, ctx) => {
  const { folderId } = await ctx.params;
  const url = new URL(req.url);
  const parsed = QuerySchema.safeParse(Object.fromEntries(url.searchParams));
  if (!parsed.success) throw new BadRequestError("Invalid query", { issues: parsed.error.issues });

  const chain = await getAncestorChain(folderId, parsed.data.max);
  return jsonOk({
    chain: chain.map((c) => ({ id: c.id, name: c.name })),
  });
});

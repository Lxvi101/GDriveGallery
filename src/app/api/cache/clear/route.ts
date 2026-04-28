import { z } from "zod";

import { clearCache, clearOrphans } from "@/lib/cache/stats";
import { jsonOk, withRoute } from "@/lib/api/withRoute";
import { BadRequestError } from "@/lib/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({
  /**
   * - `all`     : wipe every cached thumbnail (DB row + on-disk file).
   *               The warmer will re-populate in the background.
   * - `orphans` : remove only thumbnails for files no longer in the index.
   *               Reclaims space after Drive deletions without sacrificing speed.
   */
  mode: z.enum(["all", "orphans"]).default("orphans"),
});

/** POST /api/cache/clear — wipe cache (or just orphans). */
export const POST = withRoute(async (req) => {
  let body: unknown = {};
  try {
    body = await req.json();
  } catch {
    /* default */
  }
  const parsed = Body.safeParse(body);
  if (!parsed.success) throw new BadRequestError("Invalid body", { issues: parsed.error.issues });

  const result =
    parsed.data.mode === "all" ? await clearCache() : await clearOrphans();
  return jsonOk({ ok: true, mode: parsed.data.mode, ...result });
});

import { getCacheStats } from "@/lib/cache/stats";
import { jsonOk, withRoute } from "@/lib/api/withRoute";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/cache/stats — totals + per-size breakdown for the sidebar. */
export const GET = withRoute(async () => {
  return jsonOk(getCacheStats());
});

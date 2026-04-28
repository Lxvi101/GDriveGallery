import { proxyMedia } from "@/lib/cache/media-stream";
import { withRoute } from "@/lib/api/withRoute";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = withRoute<{ fileId: string }>(async (req, ctx) => {
  const { fileId } = await ctx.params;
  return proxyMedia(req, fileId);
});

// Some browsers send HEAD before the actual GET on `<video>` to inspect ranges.
export const HEAD = GET;

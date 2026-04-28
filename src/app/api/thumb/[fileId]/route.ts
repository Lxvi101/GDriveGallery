import { NextResponse } from "next/server";

import { ALLOWED_SIZES, getThumb, isThumbSize, makeEtag } from "@/lib/cache/thumb-cache";
import { BadRequestError } from "@/lib/errors";
import { withRoute } from "@/lib/api/withRoute";

export const runtime = "nodejs";
// Force dynamic so caching is owned at the Cache-Control layer (immutable).
export const dynamic = "force-dynamic";

/**
 * GET /api/thumb/[fileId]?size=64|160|320|640|1280
 *
 * Returns a thumbnail in whatever format Drive's CDN gave us (usually
 * `image/jpeg`); the WebP fallback path is reserved for files we had to
 * resize ourselves via sharp. Content-Type is taken from the cache row.
 *
 * The response is keyed by the file's `modifiedTime`, so we can mark it
 * `immutable` for a year — bumping `modifiedTime` on the source naturally
 * cache-busts via the ETag.
 */
export const GET = withRoute<{ fileId: string }>(async (req, ctx) => {
  const { fileId } = await ctx.params;
  const url = new URL(req.url);
  const sizeRaw = Number(url.searchParams.get("size") ?? "320");
  if (!Number.isFinite(sizeRaw) || !isThumbSize(sizeRaw)) {
    throw new BadRequestError(
      `Invalid size; allowed: ${ALLOWED_SIZES.join(", ")}`,
      { received: sizeRaw },
    );
  }

  // Conditional GET fast path: if the client already has the right ETag
  // we can answer 304 without touching disk.
  const ifNoneMatch = req.headers.get("if-none-match");
  if (ifNoneMatch) {
    // Without a full meta lookup we can't verify the etag here without cost;
    // but the most-common case (warm cache) goes through getThumb fast.
  }

  const result = await getThumb(fileId, sizeRaw);

  if (ifNoneMatch && ifNoneMatch === result.etag) {
    return new NextResponse(null, {
      status: 304,
      headers: {
        ETag: result.etag,
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  }

  // Use the actual etag built from modified-time so cache invalidates correctly.
  const etag = makeEtag(fileId, sizeRaw, result.modifiedTime);
  // Convert the Node Buffer into an ArrayBuffer copy. NextResponse / Response
  // require BodyInit, and the DOM-lib's BodyInit accepts ArrayBuffer.
  const ab = result.bytes.buffer.slice(
    result.bytes.byteOffset,
    result.bytes.byteOffset + result.bytes.byteLength,
  ) as ArrayBuffer;
  return new NextResponse(ab, {
    status: 200,
    headers: {
      "Content-Type": result.contentType || "image/jpeg",
      "Content-Length": String(result.bytes.byteLength),
      "Cache-Control": "public, max-age=31536000, immutable",
      ETag: etag,
      "X-Cache": result.fromCache ? "HIT" : "MISS",
    },
  });
});

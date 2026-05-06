import { NextResponse } from "next/server";

import { ALLOWED_SIZES, getThumb, isThumbSize, makeEtag } from "@/lib/cache/thumb-cache";
import { noPreviewEtag, noPreviewSvg } from "@/lib/cache/placeholder";
import { BadRequestError, UnsupportedMediaError } from "@/lib/errors";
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
 * For files where we KNOW Drive can't generate a thumbnail (videos with
 * no thumbnailLink, exotic raw formats), we return a stable SVG "no
 * preview" placeholder marked `immutable` so the browser never re-requests
 * it. The underlying `UnsupportedMediaError` is also persisted as a
 * sentinel in the thumb cache, so subsequent requests short-circuit
 * without touching Drive.
 *
 * The response is keyed by the file's `modifiedTime`, so we can mark
 * successful thumbnails `immutable` for a year — bumping `modifiedTime`
 * on the source naturally cache-busts via the ETag.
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

  const ifNoneMatch = req.headers.get("if-none-match");

  let result;
  try {
    result = await getThumb(fileId, sizeRaw);
  } catch (err) {
    if (err instanceof UnsupportedMediaError) {
      return noPreviewResponse(sizeRaw, ifNoneMatch);
    }
    throw err;
  }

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

function noPreviewResponse(size: number, ifNoneMatch: string | null): NextResponse {
  const etag = noPreviewEtag(size);
  if (ifNoneMatch === etag) {
    return new NextResponse(null, {
      status: 304,
      headers: { ETag: etag, "Cache-Control": "public, max-age=86400, immutable" },
    });
  }
  const svg = noPreviewSvg(size);
  return new NextResponse(svg, {
    status: 200,
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      // Cap at 24h so the user's "Clear cache" eventually re-evaluates
      // (e.g. if Drive starts producing thumbnails for a transcoded video).
      "Cache-Control": "public, max-age=86400, immutable",
      ETag: etag,
      "X-Cache": "NO-PREVIEW",
    },
  });
}

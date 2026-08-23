import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";

import sharp from "sharp";

import { drive, driveRun } from "@/lib/drive/client";
import { withRetry } from "@/lib/drive/retry";
import { requireAuthenticatedClient } from "@/lib/auth/oauth-client";
import { db } from "@/lib/db/sqlite";
import { paths } from "@/lib/config/paths";
import { CacheError, NotFoundError, UnsupportedMediaError } from "@/lib/errors";
import { logger } from "@/lib/log/logger";

import { InflightDeduper } from "./dedup";

/**
 * Disk-backed WebP thumbnail cache.
 *
 * Layout: `<paths.thumbsDir>/<fileId>_<size>.webp`
 * Index:  `thumb_cache(file_id, size, modified_time, bytes, created_at)`
 *
 * On hit, we serve the file with strong `ETag` + `immutable` cache headers.
 * On miss, we ask Drive for a thumbnail at that size (Drive's `thumbnailLink`
 * accepts an `=s<px>` suffix), re-encode through `sharp` to WebP@78q, and
 * write atomically (`<id>.tmp` → rename) so a concurrent reader can never
 * observe a partial file.
 */

/**
 * Supported thumbnail sizes (px on the long edge).
 *
 * - `64`  — tiny low-res preview painted instantly under the main thumbnail.
 *           ~2-5 KB on disk; loads in a single TCP round-trip even cold.
 * - `160` — small grid view fallback (rare).
 * - `320` — default visible-tile size on phones / dense desktops.
 * - `640` — wide-tile size on most desktops.
 * - `1280`— large hero / lightbox preview.
 */
export const ALLOWED_SIZES = [64, 160, 320, 640, 1280] as const;
export type ThumbSize = (typeof ALLOWED_SIZES)[number];

/** The size we eagerly pre-warm in the background for every indexed file. */
export const WARM_SIZE: ThumbSize = 320;
/** The instant-paint preview size. */
export const PREVIEW_SIZE: ThumbSize = 64;

/**
 * Sentinel content-type marking a `thumb_cache` row as "we tried to build
 * this and it isn't possible" (e.g. video with no thumbnailLink). The row
 * carries 0 bytes; nothing is written to disk. Future `getThumb` calls
 * recognize the sentinel and throw `UnsupportedMediaError` immediately
 * without re-attempting any Drive fetch — and the warmer's seed query
 * counts the sentinel as "already cached" so it stops re-queueing them.
 */
export const UNSUPPORTED_CONTENT_TYPE = "none/unsupported";

export function isThumbSize(n: number): n is ThumbSize {
  return (ALLOWED_SIZES as readonly number[]).includes(n);
}

const log = () => logger().child({ component: "thumb-cache" });
const inflight = new InflightDeduper<{ bytes: Buffer; contentType: string }>();

interface FileMeta {
  id: string;
  modified_time: string;
  thumbnail_link: string | null;
  mime_type: string;
  size: number | null;
}

interface CachedRow {
  bytes: number;
  modified_time: string;
  content_type: string;
}

function thumbPath(fileId: string, size: ThumbSize): string {
  // The on-disk extension is just a label; the actual MIME type lives in
  // `thumb_cache.content_type` and is what we send to the browser. Older
  // cached files were always WebP, so the historical extension carries on.
  return path.join(paths.thumbsDir, `${fileId}_${size}.webp`);
}

function getCachedRow(fileId: string, size: ThumbSize): CachedRow | undefined {
  return db()
    .prepare(
      "SELECT bytes, modified_time, content_type FROM thumb_cache WHERE file_id = ? AND size = ?",
    )
    .get(fileId, size) as CachedRow | undefined;
}

function indexCached(
  fileId: string,
  size: ThumbSize,
  modifiedTime: string,
  bytes: number,
  contentType: string,
): void {
  db()
    .prepare(
      `INSERT INTO thumb_cache (file_id, size, modified_time, bytes, created_at, content_type)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(file_id, size) DO UPDATE SET
         modified_time = excluded.modified_time,
         bytes = excluded.bytes,
         created_at = excluded.created_at,
         content_type = excluded.content_type`,
    )
    .run(fileId, size, modifiedTime, bytes, Date.now(), contentType);
}

function readCachedFile(fileId: string, size: ThumbSize): Promise<Buffer> {
  return fsp.readFile(thumbPath(fileId, size));
}

/**
 * Resolve the file's metadata (modified_time + thumbnailLink). We try the
 * local index first; if it's missing (e.g. a brand-new file before the next
 * sync tick) we fall back to a single Drive metadata fetch.
 */
async function loadFileMeta(fileId: string): Promise<FileMeta> {
  const local = db()
    .prepare("SELECT id, modified_time, thumbnail_link, mime_type, size FROM files WHERE id = ?")
    .get(fileId) as FileMeta | undefined;
  if (local) return local;

  const d = await drive();
  const res = await driveRun(() =>
    withRetry(
      () => d.files.get({ fileId, fields: "id,modifiedTime,thumbnailLink,mimeType,size" }),
      {
        op: "files.get",
      },
    ),
  );
  if (!res.data.id) throw new NotFoundError("File not found");
  return {
    id: res.data.id,
    modified_time: res.data.modifiedTime ?? new Date().toISOString(),
    thumbnail_link: res.data.thumbnailLink ?? null,
    mime_type: res.data.mimeType ?? "application/octet-stream",
    size: res.data.size != null ? Number(res.data.size) : null,
  };
}

function rewriteThumbLink(link: string, size: ThumbSize): string {
  // Drive thumbnail links look like `https://lh3.googleusercontent.com/.../=s220`
  // Replace any =s<digits> suffix; if none, append.
  if (/=s\d+$/.test(link)) return link.replace(/=s\d+$/, `=s${size}`);
  if (link.includes("=s")) return link.replace(/=s[^&]*/, `=s${size}`);
  return link + (link.includes("?") ? "&" : "?") + `sz=s${size}`;
}

interface FetchedThumb {
  bytes: Buffer;
  /** Real MIME type as reported by the source. */
  contentType: string;
  /** Where it came from — useful when we need to decide whether to fall back. */
  source: "thumbnailLink" | "alt=media";
}

/** Hard cap on how long we wait for a thumbnailLink CDN response. */
const THUMB_LINK_TIMEOUT_MS = 8_000;

/**
 * Hard cap on how big a source file we'll download via `alt=media` to feed
 * to sharp. Beyond this, the bandwidth/CPU cost outweighs any chance of
 * getting a usable thumbnail (and we should have one from `thumbnailLink`
 * anyway, since Drive itself capped it).
 */
const ALT_MEDIA_SIZE_CAP_BYTES = 25 * 1024 * 1024; // 25 MB

async function fetchFromThumbnailLink(
  meta: FileMeta,
  size: ThumbSize,
): Promise<FetchedThumb | null> {
  if (!meta.thumbnail_link) return null;
  const url = rewriteThumbLink(meta.thumbnail_link, size);
  const auth = await requireAuthenticatedClient();
  const tokenResp = await auth.getAccessToken();
  const token = tokenResp?.token ?? null;
  const headers: HeadersInit = token ? { Authorization: `Bearer ${token}` } : {};

  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), THUMB_LINK_TIMEOUT_MS);
  try {
    const resp = await fetch(url, { headers, signal: ac.signal });
    if (!resp.ok) {
      log().debug(
        { status: resp.status, fileId: meta.id },
        "thumbnailLink fetch failed; will try alt=media",
      );
      return null;
    }
    // Drive sometimes returns an HTML "Sorry, ..." page with status 200 for
    // links that don't have a real thumbnail. Validate Content-Type.
    const contentType = (resp.headers.get("content-type") ?? "").split(";")[0]?.trim() ?? "";
    if (!contentType.startsWith("image/")) {
      log().debug(
        { fileId: meta.id, contentType },
        "thumbnailLink returned non-image content; will try alt=media",
      );
      return null;
    }
    const ab = await resp.arrayBuffer();
    if (ab.byteLength === 0) return null;
    return { bytes: Buffer.from(ab), contentType, source: "thumbnailLink" };
  } catch (err) {
    if ((err as Error)?.name === "AbortError") {
      log().debug({ fileId: meta.id }, "thumbnailLink fetch timed out");
    } else {
      log().debug({ fileId: meta.id, err: (err as Error).message }, "thumbnailLink fetch errored");
    }
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchFromAltMedia(meta: FileMeta): Promise<FetchedThumb | null> {
  // 1) Videos: there's no point downloading a multi-hundred-MB file just to
  //    hand it to sharp, which can't decode video bytes anyway. Drive's
  //    thumbnailLink IS the only sensible source for a video poster; if that
  //    didn't work, we're done.
  if (meta.mime_type.startsWith("video/")) {
    log().debug({ fileId: meta.id, mime: meta.mime_type }, "skipping alt=media for video");
    return null;
  }

  // 2) Per-image size cap. Drive's thumbnailLink would have given us a
  //    decent thumb for anything reasonable, so files that fall through to
  //    here AND are this large probably aren't going to play nice with sharp
  //    either (e.g. enormous TIFFs).
  if (meta.size != null && meta.size > ALT_MEDIA_SIZE_CAP_BYTES) {
    log().debug(
      { fileId: meta.id, sizeMB: Math.round(meta.size / 1024 / 1024) },
      "skipping alt=media for oversize file",
    );
    return null;
  }

  const d = await drive();
  const res = await driveRun(() =>
    withRetry(
      () => d.files.get({ fileId: meta.id, alt: "media" }, { responseType: "arraybuffer" }),
      { op: "files.get.media" },
    ),
  );
  return {
    bytes: Buffer.from(res.data as ArrayBuffer),
    contentType: meta.mime_type || "application/octet-stream",
    source: "alt=media",
  };
}

async function encodeWebp(input: Buffer, size: ThumbSize): Promise<Buffer> {
  // `failOn: "none"` is the most permissive setting; it still throws on
  // structurally-broken or unrecognized inputs (HEIC without libheif, SVG,
  // raw camera files, animated GIFs in some builds, etc.). The caller
  // catches and falls back to alt=media in that case.
  return sharp(input, { failOn: "none", animated: false })
    .rotate()
    .resize({ width: size, height: size, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 78, effort: 4 })
    .toBuffer();
}

async function writeAtomically(target: string, bytes: Buffer): Promise<void> {
  await fsp.mkdir(path.dirname(target), { recursive: true });
  const tmp = `${target}.${process.pid}.${Date.now()}.tmp`;
  await fsp.writeFile(tmp, bytes);
  await fsp.rename(tmp, target);
}

export interface ThumbResult {
  bytes: Buffer;
  etag: string;
  modifiedTime: string;
  contentType: string;
  fromCache: boolean;
}

interface BuiltThumb {
  bytes: Buffer;
  contentType: string;
}

/** Look up a thumbnail; build it if missing or stale. */
export async function getThumb(fileId: string, size: ThumbSize): Promise<ThumbResult> {
  const meta = await loadFileMeta(fileId);
  const cached = getCachedRow(fileId, size);

  // Sentinel hit: we previously determined this file can't be thumbnailed.
  // Throw fast — no Drive call, no sharp call, no log noise.
  if (
    cached &&
    cached.content_type === UNSUPPORTED_CONTENT_TYPE &&
    cached.modified_time === meta.modified_time
  ) {
    throw new UnsupportedMediaError(`No thumbnail available for ${fileId}@${size}`);
  }

  const onDisk = fs.existsSync(thumbPath(fileId, size));

  if (cached && cached.modified_time === meta.modified_time && onDisk) {
    const bytes = await readCachedFile(fileId, size);
    return {
      bytes,
      contentType: cached.content_type,
      etag: makeEtag(fileId, size, meta.modified_time),
      modifiedTime: meta.modified_time,
      fromCache: true,
    };
  }

  const key = `${fileId}_${size}_${meta.modified_time}`;
  const built: BuiltThumb = await inflight
    .run(key, async () => {
      // Three-stage strategy, fastest path first:
      //
      //   1. Fast path — fetch Drive's `thumbnailLink` and SAVE THE RAW BYTES.
      //      Drive's CDN already resized to `=s<size>`, so re-encoding through
      //      sharp would burn ~30-100 ms of CPU per call for marginal disk
      //      savings (single-user app, disk is cheap). Skipping it lets the
      //      warmer run far more in parallel without saturating CPU.
      //
      //   2. Sharp-from-CDN fallback — only used when Drive returned HTML
      //      (rare; happens for files in transient sharing states). We try to
      //      decode + re-encode whatever we got. Mostly a defensive layer.
      //
      //   3. alt=media + sharp — final fallback that fetches the FULL ORIGINAL
      //      file and resizes it. Required for HEIC, raw camera files, files
      //      with no thumbnailLink, etc. Slow but rare.
      let lastErr: unknown = null;

      // 1) Fast path: thumbnailLink, no re-encode
      const fromLink = await fetchFromThumbnailLink(meta, size).catch((err) => {
        lastErr = err;
        return null;
      });
      if (fromLink) {
        return { bytes: fromLink.bytes, contentType: fromLink.contentType };
      }

      // 2/3) Sharp fallback from alt=media (the only source we know is the
      // original file bytes, which sharp can resize correctly). Returns null
      // for video files and oversize files — we don't waste bandwidth.
      const fromAlt = await fetchFromAltMedia(meta).catch((err) => {
        lastErr = err;
        return null;
      });
      if (fromAlt) {
        try {
          const encoded = await encodeWebp(fromAlt.bytes, size);
          return { bytes: encoded, contentType: "image/webp" };
        } catch (err) {
          log().debug(
            { fileId, err: (err as Error).message },
            "sharp could not encode source from alt=media",
          );
          lastErr = err;
        }
      }

      // Both the CDN thumbnail and the alt=media + sharp paths failed. Distinguish
      // "we genuinely can't make a thumb for this" (415) from "internal failure" (500):
      // most cases here are videos with no thumbnailLink and exotic image formats — both
      // are user-visible "no preview" situations, not bugs.
      throw new UnsupportedMediaError(`No thumbnail available for ${fileId}@${size}`);
    })
    .catch((err) => {
      // If anything other than UnsupportedMediaError leaks out, wrap it cleanly.
      if (err instanceof UnsupportedMediaError) {
        // Persist the sentinel so future requests for this (fileId, size, modifiedTime)
        // short-circuit at the cache check above — no Drive round-trip, no log noise.
        // The row carries 0 bytes; nothing is written to disk.
        try {
          indexCached(fileId, size, meta.modified_time, 0, UNSUPPORTED_CONTENT_TYPE);
        } catch {
          /* persisting the sentinel is best-effort */
        }
        throw err;
      }
      throw new CacheError(`Failed to build thumbnail for ${fileId}@${size}`, err);
    });

  await writeAtomically(thumbPath(fileId, size), built.bytes);
  indexCached(fileId, size, meta.modified_time, built.bytes.byteLength, built.contentType);

  return {
    bytes: built.bytes,
    contentType: built.contentType,
    etag: makeEtag(fileId, size, meta.modified_time),
    modifiedTime: meta.modified_time,
    fromCache: false,
  };
}

export function makeEtag(fileId: string, size: number, modifiedTime: string): string {
  return `"${fileId}-${size}-${Buffer.from(modifiedTime).toString("base64url")}"`;
}

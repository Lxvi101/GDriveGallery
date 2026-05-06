import type { DriveFile } from "./client";
import type { FileUpsert } from "@/lib/db/repositories/files";
import type { MediaKind } from "@/lib/api/types";

/** Field-list string used by every files.list / files.get / changes.list call. */
export const FILE_FIELDS =
  "id,name,mimeType,size,createdTime,modifiedTime,imageMediaMetadata,videoMediaMetadata," +
  "thumbnailLink,parents,md5Checksum,trashed";

export const FILE_LIST_FIELDS = `nextPageToken, files(${FILE_FIELDS})`;
export const CHANGES_LIST_FIELDS = `nextPageToken, newStartPageToken, changes(fileId,removed,file(${FILE_FIELDS}))`;

export const MEDIA_QUERY = "(mimeType contains 'image/' or mimeType contains 'video/')";

/**
 * Code-file extensions that Drive sometimes mis-classifies as media.
 *
 * Most notably `.mts` (ES module TypeScript) is detected as `video/mp2t`
 * (MPEG-TS — a real video container that shares the extension). For 99%
 * of users with no AVCHD camcorder footage in Drive, every `.mts` they
 * see is TypeScript source.
 *
 * Same for `.cts`. The other extensions are defensive: if Drive ever
 * starts matching them against a media MIME type, we want them out.
 *
 * All comparisons are against the lowercased file name suffix.
 */
const CODE_FILE_EXTENSIONS = [
  ".mts",
  ".cts",
  ".ts",
  ".tsx",
  ".mjs",
  ".cjs",
  ".js",
  ".jsx",
  ".vue",
  ".svelte",
] as const;

function looksLikeCodeFile(name: string): boolean {
  const lower = name.toLowerCase();
  for (const ext of CODE_FILE_EXTENSIONS) {
    if (lower.endsWith(ext)) return true;
  }
  return false;
}

/**
 * Classify a Drive file's MIME type as one of our media kinds.
 *
 * If `name` is provided, files whose name has a known code-file extension
 * are excluded — even when Drive's MIME-sniffing labelled them as media.
 * (e.g. `index.mts` → MIME `video/mp2t` → would otherwise be a "video".)
 */
export function classifyKind(
  mimeType: string | null | undefined,
  name?: string | null,
): MediaKind | null {
  if (!mimeType) return null;
  if (name && looksLikeCodeFile(name)) return null;
  if (mimeType.startsWith("image/")) return "image";
  if (mimeType.startsWith("video/")) return "video";
  return null;
}

/**
 * Map a Drive file payload to the DB row shape.
 * Returns `null` for non-media files (e.g. a folder showed up in a changes feed).
 */
export function driveFileToUpsert(file: DriveFile): FileUpsert | null {
  if (!file.id || !file.name || !file.mimeType) return null;
  if (file.trashed) {
    // Caller should treat trashed as deletion; we still return a row so callers
    // that prefer to keep them can — see filesRepo.upsertMany / deleteMany.
  }
  const kind = classifyKind(file.mimeType, file.name);
  if (!kind) return null;

  const img = file.imageMediaMetadata ?? null;
  const vid = file.videoMediaMetadata ?? null;
  const width = img?.width ?? vid?.width ?? null;
  const height = img?.height ?? vid?.height ?? null;
  const durationMs =
    vid?.durationMillis != null ? Number(vid.durationMillis) || null : null;

  return {
    id: file.id,
    name: file.name,
    mime_type: file.mimeType,
    kind,
    size: file.size != null ? Number(file.size) : null,
    created_time: file.createdTime ?? new Date().toISOString(),
    modified_time: file.modifiedTime ?? new Date().toISOString(),
    width: width ?? null,
    height: height ?? null,
    duration_ms: durationMs,
    thumbnail_link: file.thumbnailLink ?? null,
    md5: file.md5Checksum ?? null,
    parents: file.parents ? JSON.stringify(file.parents) : null,
    trashed: file.trashed ? 1 : 0,
  };
}

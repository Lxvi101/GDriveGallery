/**
 * Public type contracts shared between the API surface and the React client.
 *
 * These DTOs are deliberately UI-friendly (camelCase, derived URLs) — the
 * persistence layer (SQLite rows) uses snake_case and is mapped through
 * `repositories/files.ts`.
 */

export type MediaKind = "image" | "video";

export interface FileDTO {
  id: string;
  name: string;
  kind: MediaKind;
  mimeType: string;
  size: number | null;
  createdTime: string;
  modifiedTime: string;
  width: number | null;
  height: number | null;
  durationMs: number | null;
  /** Drive folder ids this file lives in (usually 1; can be many for shortcuts). */
  parents: string[];
  /** App-relative thumb URL; append `?size=160|320|640|1280`. */
  thumbUrl: string;
  /** App-relative range-aware media stream URL. */
  mediaUrl: string;
  /** App-relative URL forcing `Content-Disposition: attachment`. */
  downloadUrl: string;
}

export interface FilesPage {
  items: FileDTO[];
  nextCursor?: string;
  total: number;
}

export type SortKey = "modifiedTime" | "createdTime" | "name";
export type SortDirection = "asc" | "desc";

export interface GalleryFilters {
  kind?: MediaKind;
  sort: SortKey;
  dir: SortDirection;
  q?: string;
}

export interface AuthStatus {
  authenticated: boolean;
  email?: string;
  scopeMode?: "all" | "folder" | "unset";
  scopeFolderId?: string;
  scopeFolderName?: string;
}

export interface SyncStatus {
  authenticated: boolean;
  scopeConfigured: boolean;
  totalFiles: number;
  lastFullSyncAt: string | null;
  lastIncrementalAt: string | null;
  inFlight: boolean;
  lastError: string | null;
  pageTokenSet: boolean;
}

export interface DriveFolderDTO {
  id: string;
  name: string;
  hasChildren: boolean;
}

/** Server-Sent Event payload shapes. */
export type DriveEvent =
  | { type: "upsert"; files: FileDTO[] }
  | { type: "delete"; ids: string[] }
  | { type: "sync"; status: SyncStatus }
  | { type: "invalidate"; scope: "files" | "exclusions" | "all" };

export interface ExcludedFolderDTO {
  id: string;
  name: string;
  addedAt: string;
  hiddenFileCount: number;
}

export interface ApiErrorBody {
  error: { code: string; message: string; reqId?: string };
}

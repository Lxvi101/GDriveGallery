import type {
  ApiErrorBody,
  AuthStatus,
  DriveFolderDTO,
  ExcludedFolderDTO,
  FileDTO,
  FilesPage,
  GalleryFilters,
  SyncStatus,
} from "@/lib/api/types";

/**
 * Typed fetch wrapper.
 *
 * - Throws `ApiError` on non-2xx with the server's error envelope.
 * - Always sends `Accept: application/json`.
 * - Forwards an AbortSignal so react-query can cancel in-flight requests.
 */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly reqId?: string;

  constructor(status: number, code: string, message: string, reqId?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    if (reqId !== undefined) this.reqId = reqId;
  }
}

interface RequestOptions {
  signal?: AbortSignal;
  body?: unknown;
  method?: string;
  headers?: HeadersInit;
}

async function request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const init: RequestInit = {
    method: opts.method ?? "GET",
    headers: {
      Accept: "application/json",
      ...(opts.body != null ? { "Content-Type": "application/json" } : {}),
      ...(opts.headers ?? {}),
    },
    ...(opts.signal ? { signal: opts.signal } : {}),
    ...(opts.body != null ? { body: JSON.stringify(opts.body) } : {}),
  };

  const res = await fetch(path, init);

  if (!res.ok) {
    let body: ApiErrorBody | null = null;
    try {
      body = (await res.json()) as ApiErrorBody;
    } catch {
      /* not JSON */
    }
    throw new ApiError(
      res.status,
      body?.error?.code ?? "HTTP_ERROR",
      body?.error?.message ?? `Request failed with ${res.status}`,
      body?.error?.reqId,
    );
  }
  // Some endpoints (304, 204) won't have a body
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export interface FetchFilesParams extends GalleryFilters {
  cursor?: string;
  limit?: number;
}

function buildQuery(params: Record<string, string | number | undefined>): string {
  const usp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== "") usp.set(k, String(v));
  }
  const s = usp.toString();
  return s ? `?${s}` : "";
}

export const api = {
  authStatus: (signal?: AbortSignal): Promise<AuthStatus> =>
    request<AuthStatus>("/api/auth/status", signal ? { signal } : {}),

  syncStatus: (signal?: AbortSignal): Promise<SyncStatus> =>
    request<SyncStatus>("/api/sync/status", signal ? { signal } : {}),

  triggerSync: (mode: "full" | "incremental"): Promise<{ ok: true; upserts: number; deletes: number }> =>
    request("/api/sync/run", { method: "POST", body: { mode } }),

  files: (params: FetchFilesParams, signal?: AbortSignal): Promise<FilesPage> =>
    request<FilesPage>(
      `/api/files${buildQuery({
        cursor: params.cursor,
        limit: params.limit ?? 60,
        kind: params.kind,
        sort: params.sort,
        dir: params.dir,
        q: params.q,
      })}`,
      signal ? { signal } : {},
    ),

  file: (id: string, signal?: AbortSignal): Promise<FileDTO> =>
    request<FileDTO>(`/api/files/${encodeURIComponent(id)}`, signal ? { signal } : {}),

  folders: (parent: string, signal?: AbortSignal): Promise<{ parent: string; folders: DriveFolderDTO[] }> =>
    request(`/api/drive/folders${buildQuery({ parent })}`, signal ? { signal } : {}),

  folder: (id: string, signal?: AbortSignal): Promise<{ id: string; name: string }> =>
    request(`/api/drive/folder/${encodeURIComponent(id)}`, signal ? { signal } : {}),

  folderAncestors: (
    id: string,
    max: number,
    signal?: AbortSignal,
  ): Promise<{ chain: Array<{ id: string; name: string }> }> =>
    request(
      `/api/drive/folder/${encodeURIComponent(id)}/ancestors${buildQuery({ max })}`,
      signal ? { signal } : {},
    ),

  setupScope: (
    body: { mode: "all" } | { mode: "folder"; folderId: string },
  ): Promise<{ ok: true; scope: { mode: "all" | "folder"; folderId?: string; folderName?: string } | null }> =>
    request("/api/setup/scope", { method: "POST", body }),

  // --- exclusions ---
  listExclusions: (signal?: AbortSignal): Promise<{ items: ExcludedFolderDTO[] }> =>
    request("/api/exclusions", signal ? { signal } : {}),

  addExclusion: (folderId: string, folderName?: string): Promise<{ ok: true; hiddenFileCount: number }> =>
    request("/api/exclusions", { method: "POST", body: { folderId, folderName } }),

  removeExclusion: (folderId: string): Promise<{ ok: true }> =>
    request(`/api/exclusions/${encodeURIComponent(folderId)}`, { method: "DELETE" }),
};

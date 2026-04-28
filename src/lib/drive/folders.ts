import { drive, driveRun, type DriveFile } from "./client";
import { withRetry } from "./retry";

/**
 * List folders that are direct children of `parentId` (default: root).
 *
 * Used by the setup wizard's folder picker. We additionally surface
 * `hasChildren` so the UI can render disclosure arrows without a second
 * round-trip per folder.
 */
export async function listChildFolders(parentId: string = "root"): Promise<
  Array<{ id: string; name: string; hasChildren: boolean }>
> {
  const d = await drive();
  const folders: DriveFile[] = [];
  let pageToken: string | undefined;

  do {
    const res = await driveRun(() =>
      withRetry(
        () =>
          d.files.list({
            q: `'${parentId}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`,
            fields: "nextPageToken, files(id, name)",
            pageSize: 200,
            orderBy: "name",
            pageToken,
            spaces: "drive",
            includeItemsFromAllDrives: false,
            supportsAllDrives: false,
          }),
        { op: "folders.list" },
      ),
    );
    folders.push(...(res.data.files ?? []));
    pageToken = res.data.nextPageToken ?? undefined;
  } while (pageToken);

  // Probe each folder for at least one child folder to power disclosure arrows.
  // We do these in parallel through the global Drive concurrency limiter.
  const probes = await Promise.all(
    folders.map(async (f) => {
      try {
        const res = await driveRun(() =>
          withRetry(
            () =>
              d.files.list({
                q: `'${f.id}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`,
                fields: "files(id)",
                pageSize: 1,
              }),
            { op: "folders.probe" },
          ),
        );
        return (res.data.files?.length ?? 0) > 0;
      } catch {
        return false;
      }
    }),
  );

  return folders.map((f, i) => ({
    id: f.id!,
    name: f.name ?? "(untitled)",
    hasChildren: probes[i] ?? false,
  }));
}

/** Resolve a folder id to its display name (best-effort). */
export async function getFolderName(folderId: string): Promise<string | null> {
  const info = await getFolderInfo(folderId);
  return info?.name ?? null;
}

export interface FolderInfo {
  id: string;
  name: string;
  /** Immediate Drive parent ids (usually 0 or 1). Empty for "My Drive" root. */
  parents: string[];
}

/** Fetch a folder's metadata + its immediate parents. */
export async function getFolderInfo(folderId: string): Promise<FolderInfo | null> {
  const d = await drive();
  try {
    const res = await driveRun(() =>
      withRetry(
        () => d.files.get({ fileId: folderId, fields: "id,name,mimeType,parents" }),
        { op: "folders.info" },
      ),
    );
    if (res.data.mimeType !== "application/vnd.google-apps.folder") return null;
    return {
      id: res.data.id ?? folderId,
      name: res.data.name ?? folderId,
      parents: res.data.parents ?? [],
    };
  } catch {
    return null;
  }
}

/**
 * Walk upward from `folderId` (inclusive) toward the Drive root, gathering up
 * to `maxAncestors` ancestors above the start folder.
 *
 * Output is **root-first**: index 0 is the most distant ancestor, the last
 * entry is `folderId` itself. This makes the chain render as a natural
 * breadcrumb left → right or top → bottom.
 *
 * If a folder has multiple parents (Drive shortcuts), we always follow the
 * first one — picking arbitrary branches would surprise the user.
 */
export async function getAncestorChain(
  folderId: string,
  maxAncestors: number,
): Promise<FolderInfo[]> {
  const max = Math.max(0, Math.min(maxAncestors, 8));
  const start = await getFolderInfo(folderId);
  if (!start) return [];

  const chain: FolderInfo[] = [start];
  let cursor: FolderInfo | null = start;
  let visited = new Set<string>([start.id]);

  for (let i = 0; i < max; i++) {
    const parentId: string | undefined = cursor?.parents[0];
    if (!parentId || visited.has(parentId)) break;
    const parent = await getFolderInfo(parentId);
    if (!parent) break;
    chain.unshift(parent);
    visited.add(parent.id);
    cursor = parent;
  }
  return chain;
}

/**
 * Resolve every descendant folder id (including the root) for a folder subtree.
 * BFS through Drive's "single-level parents" model.
 */
export async function expandFolderSubtree(rootId: string, signal?: AbortSignal): Promise<Set<string>> {
  const d = await drive();
  const seen = new Set<string>([rootId]);
  const queue: string[] = [rootId];

  while (queue.length > 0) {
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
    const batch = queue.splice(0, 10); // process 10 parents per round
    const results = await Promise.all(
      batch.map(async (parentId) => {
        const folders: string[] = [];
        let pageToken: string | undefined;
        do {
          const res = await driveRun(() =>
            withRetry(
              () =>
                d.files.list({
                  q: `'${parentId}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`,
                  fields: "nextPageToken, files(id)",
                  pageSize: 1000,
                  pageToken,
                }),
              { op: "folders.expand" },
            ),
          );
          for (const f of res.data.files ?? []) {
            if (f.id) folders.push(f.id);
          }
          pageToken = res.data.nextPageToken ?? undefined;
        } while (pageToken);
        return folders;
      }),
    );
    for (const ids of results) {
      for (const id of ids) {
        if (!seen.has(id)) {
          seen.add(id);
          queue.push(id);
        }
      }
    }
  }
  return seen;
}

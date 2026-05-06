import { expandFolderSubtree } from "@/lib/drive/folders";
import { workspacesRepo, type WorkspaceRow } from "@/lib/db/repositories/workspaces";

/**
 * Resolve the effective sync scope across all workspaces.
 *
 * - If ANY workspace is `scope_mode = 'all'`, the union is unbounded
 *   (`{ allDrive: true }`); the sync just walks every media file.
 * - Otherwise we BFS each workspace's `scope_folder_id` once and return
 *   the union of descendant folder ids; the sync uses that to filter.
 *
 * Side effect: writes the resolved descendant set per workspace into
 * `workspace_scope_descendants` so the runtime query layer can answer
 * "is this file in workspace X's scope?" with a single JOIN.
 */
export interface UnionedScope {
  allDrive: boolean;
  /** Set of every folder id covered by ANY workspace scope, when not allDrive. */
  folderIds: Set<string>;
}

export async function resolveAndCacheWorkspaceScopes(signal?: AbortSignal): Promise<UnionedScope> {
  const workspaces = workspacesRepo.list();

  let allDrive = false;
  const union = new Set<string>();

  for (const ws of workspaces) {
    const descendants = await resolveAndCacheOne(ws, signal);
    if (ws.scope_mode === "all") {
      allDrive = true;
    } else {
      for (const d of descendants) union.add(d);
    }
  }

  return { allDrive, folderIds: union };
}

/**
 * Resolve and cache a single workspace's scope. Used by the create/edit
 * routes so the new scope is immediately query-able BEFORE the SSE
 * invalidate fires — otherwise the client refetches against an empty
 * descendants table and sees a phantom-empty gallery.
 *
 * Returns the descendant set (empty for `all` / unset scopes).
 */
export async function resolveAndCacheOne(
  ws: WorkspaceRow,
  signal?: AbortSignal,
): Promise<Set<string>> {
  if (ws.scope_mode === "all") {
    // Even when all-drive, store an empty descendant set so the query
    // layer's "is in scope" check can short-circuit cleanly.
    workspacesRepo.setScopeDescendants(ws.id, []);
    return new Set();
  }
  if (!ws.scope_folder_id) {
    workspacesRepo.setScopeDescendants(ws.id, []);
    return new Set();
  }
  const descendants = await expandFolderSubtree(ws.scope_folder_id, signal);
  workspacesRepo.setScopeDescendants(ws.id, descendants);
  return descendants;
}

/** Smallest helper for callers that only need the cached set (e.g. changes feed). */
export function isAllDrive(workspaces: WorkspaceRow[]): boolean {
  return workspaces.some((w) => w.scope_mode === "all");
}

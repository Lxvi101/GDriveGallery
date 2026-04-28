import { settingsRepo } from "@/lib/db/repositories/settings";
import { workspacesRepo, type WorkspaceRow } from "@/lib/db/repositories/workspaces";

/**
 * Returns the active workspace, or `null` if the user has none.
 *
 * Self-healing: if the active id points to a deleted workspace (or no
 * active id is set), we fall back to the first workspace and persist that
 * choice. The setup wizard handles the "no workspaces at all" case
 * separately at the route layer.
 */
export function getActiveWorkspace(): WorkspaceRow | null {
  const id = settingsRepo.getActiveWorkspaceId();
  if (id) {
    const ws = workspacesRepo.byId(id);
    if (ws) return ws;
  }
  // Fall back to the first workspace if any exist.
  const all = workspacesRepo.list();
  if (all.length === 0) return null;
  const first = all[0]!;
  settingsRepo.setActiveWorkspaceId(first.id);
  return first;
}

/** Throws AuthRequired-style error if no active workspace; never returns null. */
export function requireActiveWorkspace(): WorkspaceRow {
  const ws = getActiveWorkspace();
  if (!ws) throw new Error("No active workspace");
  return ws;
}

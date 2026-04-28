import { exclusionsRepo } from "@/lib/db/repositories/exclusions";
import { favoritesRepo } from "@/lib/db/repositories/favorites";
import { filesRepo } from "@/lib/db/repositories/files";
import type { WorkspaceRow } from "@/lib/db/repositories/workspaces";
import type { WorkspaceDTO } from "@/lib/api/types";

export function workspaceToDto(row: WorkspaceRow, activeId: string | null): WorkspaceDTO {
  return {
    id: row.id,
    name: row.name,
    scopeMode: row.scope_mode,
    scopeFolderId: row.scope_folder_id ?? undefined,
    scopeFolderName: row.scope_folder_name ?? undefined,
    fileCount: filesRepo.count(row.id),
    favoriteCount: favoritesRepo.count(row.id),
    exclusionCount: exclusionsRepo.list(row.id).length,
    isActive: row.id === activeId,
  };
}

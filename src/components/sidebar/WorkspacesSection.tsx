"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";

import { api, ApiError } from "@/lib/api/client";
import { CreateWorkspaceDialog } from "@/components/workspace/CreateWorkspaceDialog";
import { Spinner } from "@/components/ui/Spinner";
import { SidebarSection } from "./Sidebar";
import { cn } from "@/lib/utils/cn";

/**
 * Sidebar section: list of workspaces with quick switch + delete.
 */
export function WorkspacesSection() {
  const qc = useQueryClient();
  const [createOpen, setCreateOpen] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ["workspaces"],
    queryFn: ({ signal }) => api.listWorkspaces(signal),
  });

  const activate = useMutation({
    mutationFn: (id: string) => api.activateWorkspace(id),
    onSuccess: (ws) => {
      qc.invalidateQueries({ queryKey: ["workspaces"] });
      qc.invalidateQueries({ queryKey: ["files"] });
      qc.invalidateQueries({ queryKey: ["exclusions"] });
      toast.success(`Switched to "${ws.name}"`);
    },
  });

  const remove = useMutation({
    mutationFn: (id: string) => api.deleteWorkspace(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["workspaces"] });
      qc.invalidateQueries({ queryKey: ["files"] });
      toast.success("Workspace deleted");
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : "Failed to delete workspace");
    },
  });

  const items = data?.items ?? [];

  return (
    <>
      <SidebarSection
        title="Workspaces"
        action={
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="text-text-muted hover:bg-surface-2 hover:text-text inline-flex h-6 items-center gap-1 rounded-[var(--radius-sm)] px-1.5 text-xs"
          >
            <PlusIcon /> New
          </button>
        }
      >
        {isLoading && (
          <div className="text-text-faint flex items-center gap-2 px-3 py-2 text-xs">
            <Spinner className="h-3 w-3" /> Loading…
          </div>
        )}
        <ul className="flex flex-col gap-0.5 px-1">
          {items.map((w) => (
            <li key={w.id}>
              <div
                className={cn(
                  "group flex items-center gap-1.5 rounded-[var(--radius-sm)] px-2 py-1.5",
                  w.isActive ? "bg-surface-2" : "hover:bg-surface-2",
                )}
              >
                <button
                  type="button"
                  onClick={() => !w.isActive && activate.mutate(w.id)}
                  disabled={w.isActive || activate.isPending}
                  className="flex min-w-0 flex-1 items-center gap-2 text-left"
                  title={
                    w.scopeMode === "all"
                      ? "All Drive"
                      : (w.scopeFolderName ?? w.scopeFolderId ?? "")
                  }
                >
                  <WorkspaceGlyph filled={w.isActive} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-text truncate text-sm">{w.name}</span>
                      {w.isActive && <ActiveDot />}
                    </div>
                    <div className="text-text-faint truncate font-mono text-[10px] tabular-nums">
                      {w.fileCount.toLocaleString()} files
                      {w.favoriteCount > 0 ? ` · ★ ${w.favoriteCount}` : ""}
                    </div>
                  </div>
                </button>
                {items.length > 1 && (
                  <button
                    type="button"
                    aria-label={`Delete workspace ${w.name}`}
                    title="Delete workspace"
                    onClick={() => {
                      if (
                        confirm(
                          `Delete workspace "${w.name}"? Files in your Drive are not affected.`,
                        )
                      ) {
                        remove.mutate(w.id);
                      }
                    }}
                    disabled={remove.isPending}
                    className="hover:text-danger opacity-0 transition-opacity duration-150 group-hover:opacity-100"
                  >
                    <TrashIcon />
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      </SidebarSection>

      <CreateWorkspaceDialog open={createOpen} onClose={() => setCreateOpen(false)} />
    </>
  );
}

function WorkspaceGlyph({ filled = false }: { filled?: boolean }) {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 14 14"
      className={cn("flex-shrink-0", filled ? "text-accent" : "text-text-faint")}
    >
      <rect
        x="1.5"
        y="2.5"
        width="11"
        height="9"
        rx="1.5"
        fill={filled ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth="1.3"
      />
      <path
        d="M4 5.5h6M4 8.5h4"
        stroke={filled ? "white" : "currentColor"}
        strokeWidth="1.2"
        strokeLinecap="round"
      />
    </svg>
  );
}
function ActiveDot() {
  return (
    <span className="bg-accent inline-block h-1.5 w-1.5 flex-shrink-0 rounded-full" aria-hidden />
  );
}
function PlusIcon() {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10">
      <path d="M5 1v8M1 5h8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}
function TrashIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" className="text-text-faint hover:text-danger">
      <path
        d="M2 3h8M5 1.5h2M3 3l.5 7a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1L9 3"
        stroke="currentColor"
        strokeWidth="1.2"
        fill="none"
        strokeLinecap="round"
      />
    </svg>
  );
}

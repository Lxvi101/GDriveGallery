"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { api, ApiError } from "@/lib/api/client";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Spinner } from "@/components/ui/Spinner";
import { FolderPicker } from "@/components/setup/FolderPicker";
import { cn } from "@/lib/utils/cn";

interface Props {
  open: boolean;
  onClose: () => void;
}

/**
 * Modal dialog for creating a new workspace.
 *
 * Mirrors the setup wizard's "scope" step: name + scope picker (whole Drive
 * or a specific folder). Reuses the existing FolderPicker tree.
 */
export function CreateWorkspaceDialog({ open, onClose }: Props) {
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [scopeMode, setScopeMode] = useState<"all" | "folder">("all");
  const [folder, setFolder] = useState<{ id: string; name: string } | null>(null);
  const [activate, setActivate] = useState(true);

  useEffect(() => {
    if (open) {
      setName("");
      setScopeMode("all");
      setFolder(null);
      setActivate(true);
    }
  }, [open]);

  // Esc to close + body scroll lock
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const original = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = original;
    };
  }, [open, onClose]);

  const create = useMutation({
    mutationFn: () =>
      api.createWorkspace({
        name: name.trim(),
        scope:
          scopeMode === "all"
            ? { mode: "all" }
            : { mode: "folder", folderId: folder!.id, folderName: folder!.name },
        activate,
      }),
    onSuccess: (ws) => {
      qc.invalidateQueries({ queryKey: ["workspaces"] });
      qc.invalidateQueries({ queryKey: ["files"] });
      qc.invalidateQueries({ queryKey: ["sync-status"] });
      toast.success(`Created "${ws.name}"`);
      onClose();
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : "Failed to create workspace");
    },
  });

  if (!open) return null;
  const valid = name.trim().length > 0 && (scopeMode === "all" || folder != null);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Create workspace"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-md"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="border-border bg-surface flex w-full max-w-md flex-col gap-4 rounded-[var(--radius-lg)] border p-5 shadow-[var(--shadow-elevated)]">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-text text-base font-medium">New workspace</h2>
            <p className="text-text-muted mt-1 text-xs">
              A workspace is a saved scope. Each one keeps its own exclusions and favorites.
            </p>
          </div>
          <IconButton aria-label="Close" onClick={onClose}>
            <svg width="14" height="14" viewBox="0 0 14 14">
              <path
                d="M3 3l8 8M11 3l-8 8"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </svg>
          </IconButton>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="ws-name" className="text-text-muted text-xs">
            Name
          </label>
          <input
            id="ws-name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Family photos"
            autoFocus
            className="border-border bg-surface-2 focus:border-accent h-9 rounded-[var(--radius-md)] border px-2.5 text-sm focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <ScopeOption
            selected={scopeMode === "all"}
            onClick={() => setScopeMode("all")}
            title="Whole Drive"
            description="Every image and video"
          />
          <ScopeOption
            selected={scopeMode === "folder"}
            onClick={() => setScopeMode("folder")}
            title="Specific folder"
            description="One folder + subfolders"
          />
        </div>

        {scopeMode === "folder" && <FolderPicker onChange={setFolder} />}

        <label className="text-text-muted flex items-center gap-2 text-xs">
          <input
            type="checkbox"
            checked={activate}
            onChange={(e) => setActivate(e.target.checked)}
            className="accent-[color:var(--accent)]"
          />
          Switch to this workspace after creating
        </label>

        <div className="flex items-center justify-end gap-2">
          {create.isPending && <Spinner className="text-text-faint" />}
          <Button variant="ghost" size="sm" onClick={onClose} disabled={create.isPending}>
            Cancel
          </Button>
          <Button size="sm" onClick={() => create.mutate()} disabled={!valid || create.isPending}>
            Create workspace
          </Button>
        </div>
      </div>
    </div>
  );
}

function ScopeOption({
  selected,
  onClick,
  title,
  description,
}: {
  selected: boolean;
  onClick: () => void;
  title: string;
  description: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex flex-col items-start gap-1 rounded-[var(--radius-md)] border p-3 text-left transition-colors",
        selected ? "border-accent bg-surface-2" : "border-border hover:bg-surface-2",
      )}
    >
      <span className="text-text text-sm font-medium">{title}</span>
      <span className="text-text-muted text-xs">{description}</span>
    </button>
  );
}

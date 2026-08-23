"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Spinner } from "@/components/ui/Spinner";
import { FolderPicker } from "@/components/setup/FolderPicker";
import { api, ApiError } from "@/lib/api/client";

interface Props {
  open: boolean;
  onClose: () => void;
}

/**
 * Modal dialog: pick a folder, exclude it.
 *
 * Reuses the same FolderPicker tree the setup wizard uses, so the user gets
 * consistent navigation. On success, invalidates the exclusions list — the
 * SSE `invalidate` event also lands and re-fetches the file grid.
 */
export function AddExclusionDialog({ open, onClose }: Props) {
  const qc = useQueryClient();
  const [selected, setSelected] = useState<{ id: string; name: string } | null>(null);

  // Reset selection whenever the dialog reopens
  useEffect(() => {
    if (open) setSelected(null);
  }, [open]);

  // Esc to close
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  // Lock body scroll
  useEffect(() => {
    if (!open) return;
    const original = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = original;
    };
  }, [open]);

  const mutation = useMutation({
    mutationFn: (sel: { id: string; name: string }) => api.addExclusion(sel.id, sel.name),
    onSuccess: (data, sel) => {
      qc.invalidateQueries({ queryKey: ["exclusions"] });
      qc.invalidateQueries({ queryKey: ["files"] });
      toast.success(
        data.hiddenFileCount > 0
          ? `Excluded "${sel.name}" — ${data.hiddenFileCount.toLocaleString()} files hidden`
          : `Excluded "${sel.name}"`,
      );
      onClose();
    },
    onError: (err) => {
      const msg = err instanceof ApiError ? err.message : "Failed to add exclusion";
      toast.error(msg);
    },
  });

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Exclude a folder"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-md"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="border-border bg-surface flex w-full max-w-md flex-col gap-4 rounded-[var(--radius-lg)] border p-5 shadow-[var(--shadow-elevated)]">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-text text-base font-medium">Exclude a folder</h2>
            <p className="text-text-muted mt-1 text-xs">
              Hides everything inside this folder and its subfolders from the gallery.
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

        <FolderPicker onChange={setSelected} />

        <div className="flex items-center justify-end gap-2">
          {mutation.isPending && <Spinner className="text-text-faint" />}
          <Button variant="ghost" size="sm" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button
            size="sm"
            onClick={() => selected && mutation.mutate(selected)}
            disabled={!selected || mutation.isPending}
          >
            Exclude
          </Button>
        </div>
      </div>
    </div>
  );
}

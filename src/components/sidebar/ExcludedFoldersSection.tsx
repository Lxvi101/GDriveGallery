"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { api } from "@/lib/api/client";
import { Spinner } from "@/components/ui/Spinner";
import { SidebarSection } from "./Sidebar";

interface Props {
  onAddRequest: () => void;
}

/**
 * Sidebar section: list of folders the user has excluded in the active
 * workspace. Click trash to remove an exclusion (cascade-deletes its
 * descendant cache); "+ Add" opens the FolderPicker dialog.
 */
export function ExcludedFoldersSection({ onAddRequest }: Props) {
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ["exclusions"],
    queryFn: ({ signal }) => api.listExclusions(signal),
    staleTime: 60_000,
  });

  const remove = useMutation({
    mutationFn: (folderId: string) => api.removeExclusion(folderId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["exclusions"] });
      qc.invalidateQueries({ queryKey: ["files"] });
      toast.success("Folder restored to gallery");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to remove exclusion");
    },
  });

  const items = data?.items ?? [];

  return (
    <SidebarSection
      title="Excluded folders"
      action={
        <button
          type="button"
          onClick={onAddRequest}
          className="text-text-muted hover:bg-surface-2 hover:text-text inline-flex h-6 items-center gap-1 rounded-[var(--radius-sm)] px-1.5 text-xs"
        >
          <PlusIcon /> Add
        </button>
      }
    >
      {isLoading && (
        <div className="text-text-faint flex items-center gap-2 px-3 py-2 text-xs">
          <Spinner className="h-3 w-3" /> Loading…
        </div>
      )}
      {!isLoading && items.length === 0 && (
        <p className="text-text-faint px-3 py-2 text-xs leading-relaxed">
          Nothing excluded in this workspace yet. Folders you exclude here are hidden from the
          gallery and its file count.
        </p>
      )}
      {items.length > 0 && (
        <ul className="flex flex-col gap-0.5 px-1">
          {items.map((item) => (
            <li key={item.id}>
              <div className="group text-text hover:bg-surface-2 flex items-center gap-1.5 rounded-[var(--radius-sm)] px-2 py-1.5 text-sm">
                <FolderGlyph />
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate" title={item.name}>
                    {item.name}
                  </span>
                  {item.hiddenFileCount > 0 && (
                    <span className="text-text-faint font-mono text-[10px] tabular-nums">
                      {item.hiddenFileCount.toLocaleString()} hidden
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  aria-label={`Remove exclusion for ${item.name}`}
                  title="Remove"
                  onClick={() => remove.mutate(item.id)}
                  disabled={remove.isPending}
                  className="hover:text-danger opacity-0 transition-opacity duration-150 group-hover:opacity-100"
                >
                  <TrashIcon />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </SidebarSection>
  );
}

function FolderGlyph() {
  return (
    <svg width="13" height="13" viewBox="0 0 14 14" className="text-text-faint flex-shrink-0">
      <path
        d="M1.5 3.5a1 1 0 0 1 1-1h2.6a1 1 0 0 1 .8.4l.5.7a1 1 0 0 0 .8.4h4.3a1 1 0 0 1 1 1V11a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1V3.5z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.2"
      />
    </svg>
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

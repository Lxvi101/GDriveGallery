"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { api } from "@/lib/api/client";
import { cn } from "@/lib/utils/cn";
import { Spinner } from "@/components/ui/Spinner";

interface NodeProps {
  id: string;
  name: string;
  hasChildren: boolean;
  depth: number;
  selectedId: string | null;
  onSelect: (id: string, name: string) => void;
}

function FolderNode({ id, name, hasChildren, depth, selectedId, onSelect }: NodeProps) {
  const [open, setOpen] = useState(false);
  const selected = selectedId === id;

  const { data, isFetching } = useQuery({
    queryKey: ["folders", id],
    queryFn: ({ signal }) => api.folders(id, signal),
    enabled: open,
    staleTime: 60_000,
  });

  return (
    <div>
      <div
        className={cn(
          "group flex items-center gap-1 rounded-[var(--radius-sm)] px-1.5 py-1 text-sm",
          "hover:bg-surface-2 transition-colors",
          selected && "bg-surface-2",
        )}
        style={{ paddingLeft: `${depth * 14 + 6}px` }}
      >
        <button
          type="button"
          onClick={() => hasChildren && setOpen((v) => !v)}
          aria-label={open ? "Collapse" : "Expand"}
          aria-expanded={open}
          className={cn(
            "text-text-faint flex h-5 w-5 items-center justify-center",
            !hasChildren && "invisible",
          )}
        >
          <svg
            width="10"
            height="10"
            viewBox="0 0 10 10"
            className={cn("transition-transform duration-150", open ? "rotate-90" : "rotate-0")}
          >
            <path
              d="M3 1l4 4-4 4"
              stroke="currentColor"
              strokeWidth="1.5"
              fill="none"
              strokeLinecap="round"
            />
          </svg>
        </button>

        <button
          type="button"
          onClick={() => onSelect(id, name)}
          className="flex flex-1 items-center gap-2 truncate text-left"
        >
          <FolderGlyph filled={selected} />
          <span className="truncate">{name}</span>
        </button>
      </div>

      {open && (
        <div>
          {isFetching && !data && (
            <div
              className="text-text-faint px-3 py-2 text-xs"
              style={{ paddingLeft: `${depth * 14 + 28}px` }}
            >
              <Spinner className="mr-2 h-3 w-3" /> Loading…
            </div>
          )}
          {data?.folders.length === 0 && (
            <div
              className="text-text-faint px-3 py-1 text-xs"
              style={{ paddingLeft: `${depth * 14 + 28}px` }}
            >
              (empty)
            </div>
          )}
          {data?.folders.map((f) => (
            <FolderNode
              key={f.id}
              id={f.id}
              name={f.name}
              hasChildren={f.hasChildren}
              depth={depth + 1}
              selectedId={selectedId}
              onSelect={onSelect}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function FolderGlyph({ filled }: { filled: boolean }) {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 14 14"
      className={filled ? "text-accent" : "text-text-faint"}
    >
      <path
        d="M1.5 3.5a1 1 0 0 1 1-1h2.6a1 1 0 0 1 .8.4l.5.7a1 1 0 0 0 .8.4h4.3a1 1 0 0 1 1 1V11a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1V3.5z"
        fill={filled ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth="1.2"
      />
    </svg>
  );
}

export interface FolderPickerProps {
  onChange: (selection: { id: string; name: string } | null) => void;
}

export function FolderPicker({ onChange }: FolderPickerProps) {
  const [selected, setSelected] = useState<{ id: string; name: string } | null>(null);

  const { data, isLoading, error } = useQuery({
    queryKey: ["folders", "root"],
    queryFn: ({ signal }) => api.folders("root", signal),
    staleTime: 60_000,
  });

  const handleSelect = (id: string, name: string) => {
    const next = { id, name };
    setSelected(next);
    onChange(next);
  };

  return (
    <div className="border-border bg-surface rounded-[var(--radius-md)] border">
      <div className="border-border text-text-muted flex items-center justify-between border-b px-3 py-2 text-xs">
        <span>My Drive</span>
        {selected && <span className="text-text font-mono">✓ {selected.name}</span>}
      </div>
      <div className="max-h-[300px] overflow-auto py-1">
        {isLoading && (
          <div className="text-text-muted flex items-center justify-center py-8">
            <Spinner className="mr-2" /> Loading folders…
          </div>
        )}
        {error && (
          <div className="text-danger px-3 py-4 text-sm">
            Failed to load folders. Please check that you completed the Google sign-in step.
          </div>
        )}
        {data?.folders.length === 0 && (
          <div className="text-text-muted px-3 py-4 text-sm">No folders found in My Drive.</div>
        )}
        {data?.folders.map((f) => (
          <FolderNode
            key={f.id}
            id={f.id}
            name={f.name}
            hasChildren={f.hasChildren}
            depth={0}
            selectedId={selected?.id ?? null}
            onSelect={handleSelect}
          />
        ))}
      </div>
    </div>
  );
}

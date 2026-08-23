"use client";

import { useMutation, useQueryClient, type InfiniteData } from "@tanstack/react-query";
import { useRef, useState } from "react";

import { ExcludeParentPopover } from "@/components/grid/ExcludeParentPopover";
import { IconButton } from "@/components/ui/IconButton";
import { api } from "@/lib/api/client";
import type { FileDTO, FilesPage } from "@/lib/api/types";

interface Props {
  file: FileDTO;
  onOpen: () => void;
  /** Tile width in CSS px — used to hide the cluster on tiles too small to host it. */
  tileWidth: number;
}

/**
 * Width threshold below which the action cluster is hidden. Five 28-px
 * icons + gaps + padding total ~152 px; on narrower tiles the cluster used
 * to overflow the tile boundary. The lightbox surfaces every action the
 * cluster contains, so hiding it on small tiles is purely cosmetic.
 */
const ACTIONS_MIN_TILE_WIDTH = 200;

/** Hover overlay action cluster (favorite / download / hide-folder / open-in-Drive / lightbox). */
export function TileActions({ file, onOpen, tileWidth }: Props) {
  const hideFolderBtnRef = useRef<HTMLButtonElement | null>(null);
  const [popoverOpen, setPopoverOpen] = useState(false);
  const showCluster = tileWidth >= ACTIONS_MIN_TILE_WIDTH;

  const qc = useQueryClient();
  const toggleFavorite = useMutation({
    mutationFn: () => (file.isFavorite ? api.removeFavorite(file.id) : api.addFavorite(file.id)),
    onMutate: async () => {
      // Optimistic: flip the flag in every cached page right away so the
      // star feels instant. SSE invalidate will revalidate shortly after.
      const next = !file.isFavorite;
      qc.setQueriesData<InfiniteData<FilesPage> | undefined>({ queryKey: ["files"] }, (data) => {
        if (!data) return data;
        return {
          ...data,
          pages: data.pages.map((p) => ({
            ...p,
            items: p.items.map((it) => (it.id === file.id ? { ...it, isFavorite: next } : it)),
          })),
        };
      });
      return { next };
    },
    onError: () => {
      // Best-effort revert
      qc.invalidateQueries({ queryKey: ["files"] });
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ["workspaces"] });
    },
  });

  return (
    <>
      {showCluster && (
        <div
          // While the popover is open, force the cluster to stay visible so the
          // user can see what they're acting on as the popover floats above.
          data-popover-open={popoverOpen ? "" : undefined}
          className="pointer-events-auto absolute top-1.5 right-1.5 flex gap-0.5 rounded-[var(--radius-sm)] bg-black/55 p-0.5 opacity-0 backdrop-blur-sm transition-opacity duration-150 group-focus-within:opacity-100 group-hover:opacity-100 data-[popover-open]:opacity-100"
        >
          <button
            type="button"
            aria-label={file.isFavorite ? `Unfavorite ${file.name}` : `Favorite ${file.name}`}
            aria-pressed={file.isFavorite}
            title={file.isFavorite ? "Unfavorite" : "Favorite"}
            onClick={(e) => {
              e.stopPropagation();
              toggleFavorite.mutate();
            }}
            className="inline-flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] text-white/85 transition-colors hover:bg-white/10 hover:text-white"
          >
            <StarIcon filled={file.isFavorite} />
          </button>
          <a
            href={file.downloadUrl}
            download={file.name}
            aria-label={`Download ${file.name}`}
            title="Download"
            className="inline-flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] text-white/85 transition-colors hover:bg-white/10 hover:text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <DownloadIcon />
          </a>
          <button
            ref={hideFolderBtnRef}
            type="button"
            aria-label="Hide containing folder"
            aria-haspopup="menu"
            aria-expanded={popoverOpen}
            title="Hide containing folder"
            className="inline-flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] text-white/85 transition-colors hover:bg-white/10 hover:text-white"
            onClick={(e) => {
              e.stopPropagation();
              setPopoverOpen((v) => !v);
            }}
          >
            <FolderHideIcon />
          </button>
          <a
            href={`https://drive.google.com/file/d/${file.id}/view`}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Open ${file.name} in Drive`}
            title="Open in Drive"
            className="inline-flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] text-white/85 transition-colors hover:bg-white/10 hover:text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <ExternalIcon />
          </a>
          <IconButton
            aria-label={`View ${file.name}`}
            title="View"
            onClick={(e) => {
              e.stopPropagation();
              onOpen();
            }}
            className="!h-7 !w-7 !text-white/85 hover:!bg-white/10 hover:!text-white"
          >
            <ExpandIcon />
          </IconButton>
        </div>
      )}

      {/* Always-visible favorite indicator when the tile is a favorite */}
      {file.isFavorite && (
        <span
          className="pointer-events-none absolute top-1.5 left-1.5 inline-flex h-5 w-5 items-center justify-center rounded-full bg-black/55 text-amber-400 backdrop-blur-sm group-hover:opacity-0"
          aria-hidden
        >
          <StarIcon filled />
        </span>
      )}

      {popoverOpen && showCluster && (
        <ExcludeParentPopover
          parents={file.parents}
          fileName={file.name}
          anchorRef={hideFolderBtnRef}
          onClose={() => setPopoverOpen(false)}
        />
      )}
    </>
  );
}

function StarIcon({ filled }: { filled: boolean }) {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 14 14"
      fill={filled ? "currentColor" : "none"}
      className={filled ? "text-amber-400" : ""}
    >
      <path
        d="M7 1.2l1.85 3.75 4.15.6-3 2.92.7 4.13L7 10.7l-3.7 1.95.7-4.13-3-2.92 4.15-.6L7 1.2z"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function DownloadIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
      <path
        d="M7 1.5v8M3.5 6L7 9.5 10.5 6M2 12.5h10"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
function FolderHideIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
      <path
        d="M1.5 3.5a1 1 0 0 1 1-1h2.6a1 1 0 0 1 .8.4l.5.7a1 1 0 0 0 .8.4h4.3a1 1 0 0 1 1 1V11a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1V3.5z"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      {/* slash through to read as 'hide' */}
      <path d="M1 13L13 1" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}
function ExternalIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
      <path
        d="M5 2H2v10h10V9M8 2h4v4M12 2L7 7"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
function ExpandIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
      <path
        d="M2 5V2h3M9 2h3v3M12 9v3H9M5 12H2V9"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

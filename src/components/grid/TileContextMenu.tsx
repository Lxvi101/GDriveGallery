"use client";

import { useMutation, useQueries, useQueryClient, type InfiniteData } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";

import { api, ApiError } from "@/lib/api/client";
import { cn } from "@/lib/utils/cn";
import { Spinner } from "@/components/ui/Spinner";
import type { FileDTO, FilesPage } from "@/lib/api/types";

const MAX_ANCESTORS = 3;

interface Props {
  file: FileDTO;
  /** Mouse coordinates in viewport space — usually `{x: e.clientX, y: e.clientY}`. */
  position: { x: number; y: number };
  onClose: () => void;
  /** Callback to open the lightbox (same handler the grid uses). */
  onOpen: () => void;
}

/**
 * Right-click context menu for a tile.
 *
 * Matches the hover cluster (favorite / download / open-in-Drive / view +
 * hide-containing-folder), but works at every tile size and doesn't depend
 * on hover. Renders into `document.body` so it escapes the tile's
 * `overflow:hidden` + `transform:scale` containing block.
 *
 * "Hide containing folder…" expands inline (no separate popover) so the
 * whole interaction stays in one floating panel.
 */
export function TileContextMenu({ file, position, onClose, onOpen }: Props) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [mounted, setMounted] = useState(false);
  const [view, setView] = useState<"main" | "hide">("main");

  useEffect(() => {
    setMounted(true);
  }, []);

  // Click-outside / Escape close
  useEffect(() => {
    if (!mounted) return;
    const onPointerDown = (e: PointerEvent) => {
      if (ref.current?.contains(e.target as Node)) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKey);
    };
  }, [mounted, onClose]);

  // Position with viewport clamping. Browsers' native menus open from the
  // cursor toward the bottom-right by default; flip if it would clip.
  useEffect(() => {
    if (!mounted) return;
    const wrap = ref.current;
    if (!wrap) return;
    const place = () => {
      const w = wrap.getBoundingClientRect();
      let top = position.y;
      let left = position.x;
      if (top + w.height > window.innerHeight - 8) top = position.y - w.height;
      if (top < 8) top = 8;
      if (left + w.width > window.innerWidth - 8) left = window.innerWidth - w.width - 8;
      if (left < 8) left = 8;
      wrap.style.top = `${Math.round(top)}px`;
      wrap.style.left = `${Math.round(left)}px`;
    };
    place();
    // ResizeObserver for the "hide" view expanding the menu's height.
    const ro = new ResizeObserver(place);
    ro.observe(wrap);
    window.addEventListener("scroll", place, true);
    return () => {
      ro.disconnect();
      window.removeEventListener("scroll", place, true);
    };
  }, [mounted, position.x, position.y]);

  if (!mounted || typeof document === "undefined") return null;

  return createPortal(
    <div
      ref={ref}
      role="menu"
      style={{ top: -9999, left: -9999 }}
      className="border-border bg-surface fixed z-[60] w-64 rounded-[var(--radius-md)] border shadow-[var(--shadow-elevated)]"
      onContextMenu={(e) => e.preventDefault()}
    >
      <p className="border-border text-text-faint truncate border-b px-3 py-2 font-mono text-[11px]">
        {file.name}
      </p>

      {view === "main" ? (
        <MainMenu
          file={file}
          onOpen={onOpen}
          onClose={onClose}
          onHideFolder={() => setView("hide")}
        />
      ) : (
        <HideFolderInline file={file} onClose={onClose} onBack={() => setView("main")} />
      )}
    </div>,
    document.body,
  );
}

// ─────────────────────────────────────────────────────────────────────────
// Main menu items
// ─────────────────────────────────────────────────────────────────────────

interface MainProps {
  file: FileDTO;
  onOpen: () => void;
  onClose: () => void;
  onHideFolder: () => void;
}

function MainMenu({ file, onOpen, onClose, onHideFolder }: MainProps) {
  const qc = useQueryClient();
  const driveUrl = `https://drive.google.com/file/d/${file.id}/view`;

  const toggleFav = useMutation({
    mutationFn: () => (file.isFavorite ? api.removeFavorite(file.id) : api.addFavorite(file.id)),
    onMutate: () => {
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
    },
    onError: () => qc.invalidateQueries({ queryKey: ["files"] }),
    onSettled: () => qc.invalidateQueries({ queryKey: ["workspaces"] }),
  });

  return (
    <ul className="py-1" role="menu">
      <Item
        icon={<StarIcon filled={file.isFavorite} />}
        label={file.isFavorite ? "Unfavorite" : "Favorite"}
        onClick={() => {
          toggleFav.mutate();
          onClose();
        }}
      />
      <Item
        icon={<ExpandIcon />}
        label="View"
        onClick={() => {
          onOpen();
          onClose();
        }}
      />
      <Item
        icon={<DownloadIcon />}
        label="Download"
        as="a"
        href={file.downloadUrl}
        download={file.name}
        onClick={() => onClose()}
      />
      <Item
        icon={<ExternalIcon />}
        label="Open in Drive"
        as="a"
        href={driveUrl}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => onClose()}
      />
      <Separator />
      <Item
        icon={<FolderHideIcon />}
        label="Hide containing folder…"
        trailing={<ChevronRight />}
        onClick={onHideFolder}
        disabled={file.parents.length === 0}
      />
    </ul>
  );
}

// ─────────────────────────────────────────────────────────────────────────
// Inline "Hide containing folder" sub-view (breadcrumb chain)
// ─────────────────────────────────────────────────────────────────────────

interface HideProps {
  file: FileDTO;
  onClose: () => void;
  onBack: () => void;
}

function HideFolderInline({ file, onClose, onBack }: HideProps) {
  const qc = useQueryClient();

  const ancestorQueries = useQueries({
    queries: file.parents.map((id) => ({
      queryKey: ["folder-ancestors", id, MAX_ANCESTORS],
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        api.folderAncestors(id, MAX_ANCESTORS, signal),
      staleTime: 10 * 60_000,
      retry: 1,
    })),
  });

  const exclude = useMutation({
    mutationFn: (folder: { id: string; name: string }) => api.addExclusion(folder.id, folder.name),
    onSuccess: (data, folder) => {
      qc.invalidateQueries({ queryKey: ["files"] });
      qc.invalidateQueries({ queryKey: ["exclusions"] });
      toast.success(
        data.hiddenFileCount > 1
          ? `Hid "${folder.name}" — ${data.hiddenFileCount.toLocaleString()} files removed`
          : `Hid "${folder.name}"`,
        {
          description: `Hidden because of ${file.name}`,
          action: {
            label: "Undo",
            onClick: async () => {
              try {
                await api.removeExclusion(folder.id);
                qc.invalidateQueries({ queryKey: ["files"] });
                qc.invalidateQueries({ queryKey: ["exclusions"] });
              } catch (err) {
                toast.error(err instanceof Error ? err.message : "Failed to undo");
              }
            },
          },
        },
      );
      onClose();
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : "Failed to exclude folder");
    },
  });

  const isLoading = ancestorQueries.some((q) => q.isLoading);
  const allFailed = file.parents.length > 0 && ancestorQueries.every((q) => q.isError);

  return (
    <div>
      <button
        type="button"
        onClick={onBack}
        className="border-border text-text-faint hover:bg-surface-2 hover:text-text flex w-full items-center gap-1.5 border-b px-3 py-1.5 text-[10px] font-semibold tracking-[0.08em] uppercase"
      >
        <ChevronLeft />
        Hide containing folder
      </button>
      <div className="max-h-[260px] overflow-auto py-1">
        {isLoading && (
          <div className="text-text-faint flex items-center gap-2 px-3 py-2 text-xs">
            <Spinner className="h-3 w-3" /> Resolving folder hierarchy…
          </div>
        )}
        {allFailed && !isLoading && (
          <p className="text-text-muted px-3 py-2 text-xs">
            Couldn't resolve the folder hierarchy.
          </p>
        )}
        {!isLoading &&
          file.parents.map((parentId, i) => {
            const q = ancestorQueries[i];
            if (!q) return null;
            const chain = q.data?.chain ?? (q.isError ? [{ id: parentId, name: parentId }] : []);
            if (chain.length === 0) return null;
            return (
              <div key={parentId} className={cn(i > 0 && "border-border mt-1 border-t pt-1")}>
                {file.parents.length > 1 && (
                  <p className="text-text-faint px-3 py-1 text-[10px] tracking-wide uppercase">
                    Path {i + 1}
                  </p>
                )}
                {chain.map((folder, depth) => {
                  const isImmediate = depth === chain.length - 1;
                  const isPending = exclude.isPending && exclude.variables?.id === folder.id;
                  return (
                    <button
                      key={folder.id}
                      type="button"
                      disabled={exclude.isPending}
                      onClick={() => exclude.mutate({ id: folder.id, name: folder.name })}
                      className={cn(
                        "group flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm",
                        "hover:bg-surface-2 disabled:opacity-50",
                      )}
                      style={{ paddingLeft: `${12 + depth * 14}px` }}
                      title={
                        isImmediate
                          ? `Hide ${folder.name} (the file's folder)`
                          : `Hide ${folder.name} and everything inside it`
                      }
                    >
                      {depth > 0 && (
                        <span aria-hidden className="text-text-faint -ml-3 flex-shrink-0 font-mono">
                          ↳
                        </span>
                      )}
                      <FolderGlyph filled={isImmediate} />
                      <span className="flex-1 truncate" title={folder.name}>
                        {folder.name}
                      </span>
                      {isPending && <Spinner className="text-text-faint h-3 w-3" />}
                    </button>
                  );
                })}
              </div>
            );
          })}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────
// Tiny menu primitives
// ─────────────────────────────────────────────────────────────────────────

interface ItemBaseProps {
  icon?: React.ReactNode;
  label: string;
  trailing?: React.ReactNode;
  onClick?: (e: React.MouseEvent) => void;
  disabled?: boolean;
}

type AnchorItemProps = ItemBaseProps & {
  as: "a";
  href: string;
  target?: string;
  rel?: string;
  download?: string | boolean;
};
type ButtonItemProps = ItemBaseProps & { as?: never };

function Item(props: AnchorItemProps | ButtonItemProps) {
  const { icon, label, trailing, onClick, disabled } = props;
  const className = cn(
    "flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm text-text",
    disabled
      ? "cursor-not-allowed opacity-50"
      : "hover:bg-surface-2 focus-visible:bg-surface-2 outline-none",
  );
  if ("as" in props && props.as === "a") {
    return (
      <li role="none">
        <a
          role="menuitem"
          href={props.href}
          target={props.target}
          rel={props.rel}
          download={props.download as string | undefined}
          aria-disabled={disabled || undefined}
          onClick={disabled ? (e) => e.preventDefault() : onClick}
          className={className}
        >
          {icon && (
            <span className="text-text-muted flex h-4 w-4 flex-shrink-0 items-center justify-center">
              {icon}
            </span>
          )}
          <span className="flex-1">{label}</span>
          {trailing}
        </a>
      </li>
    );
  }
  return (
    <li role="none">
      <button
        type="button"
        role="menuitem"
        onClick={disabled ? undefined : onClick}
        disabled={disabled}
        className={className}
      >
        {icon && (
          <span className="text-text-muted flex h-4 w-4 flex-shrink-0 items-center justify-center">
            {icon}
          </span>
        )}
        <span className="flex-1">{label}</span>
        {trailing}
      </button>
    </li>
  );
}

function Separator() {
  return <li role="separator" className="border-border my-1 border-t" />;
}

// ─────────────────────────────────────────────────────────────────────────
// Icons
// ─────────────────────────────────────────────────────────────────────────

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
function FolderHideIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
      <path
        d="M1.5 3.5a1 1 0 0 1 1-1h2.6a1 1 0 0 1 .8.4l.5.7a1 1 0 0 0 .8.4h4.3a1 1 0 0 1 1 1V11a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1V3.5z"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <path d="M1 13L13 1" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}
function FolderGlyph({ filled = false }: { filled?: boolean }) {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 14 14"
      className={cn("flex-shrink-0", filled ? "text-accent" : "text-text-faint")}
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
function ChevronRight() {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" className="text-text-faint">
      <path
        d="M3 1l4 4-4 4"
        stroke="currentColor"
        strokeWidth="1.5"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
function ChevronLeft() {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" className="text-text-faint">
      <path
        d="M7 1L3 5l4 4"
        stroke="currentColor"
        strokeWidth="1.5"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

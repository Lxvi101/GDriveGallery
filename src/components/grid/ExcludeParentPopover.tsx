"use client";

import { useMutation, useQueries, useQueryClient } from "@tanstack/react-query";
import { forwardRef, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";

import { api, ApiError } from "@/lib/api/client";
import { cn } from "@/lib/utils/cn";
import { Spinner } from "@/components/ui/Spinner";

const MAX_ANCESTORS = 3;

interface Props {
  /** Drive folder ids the file lives in. Usually 1 entry; can be more for shortcuts. */
  parents: string[];
  /** File name (used in the toast confirmation). */
  fileName: string;
  /** Called whenever the popover should close. */
  onClose: () => void;
  /** Anchor element used for click-outside detection and positioning. */
  anchorRef: React.RefObject<HTMLElement | null>;
}

/**
 * Floating panel listing the file's containing folders + up to 3 ancestors.
 *
 * For each direct parent we fetch its `chain` (root → parent) via
 * `/api/drive/folder/[id]/ancestors?max=3`. We render that chain as a tree
 * with depth-based indentation:
 *
 *     📁 Drive root          ← exclude EVERYTHING (broadest)
 *       📁 Photos
 *         📁 2024
 *           📁 Iceland       ← immediate parent of the file (narrowest)
 *
 * Any row excludes its folder + descendants. The toast carries an Undo.
 */
export function ExcludeParentPopover({ parents, fileName, onClose, anchorRef }: Props) {
  const qc = useQueryClient();
  const popoverRef = useRef<HTMLDivElement | null>(null);

  // Click-outside / Escape
  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (popoverRef.current?.contains(target)) return;
      if (anchorRef.current?.contains(target)) return;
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
  }, [onClose, anchorRef]);

  // For each direct parent, fetch the ancestor chain (root → parent inclusive)
  const ancestorQueries = useQueries({
    queries: parents.map((id) => ({
      queryKey: ["folder-ancestors", id, MAX_ANCESTORS],
      queryFn: ({ signal }: { signal: AbortSignal }) => api.folderAncestors(id, MAX_ANCESTORS, signal),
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
          description: `Hidden because of ${fileName}`,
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
  const allFailed = parents.length > 0 && ancestorQueries.every((q) => q.isError);

  return (
    <Panel ref={popoverRef} anchorRef={anchorRef}>
      <p className="border-b border-border px-3 py-2 text-[10px] font-semibold tracking-[0.08em] text-text-faint uppercase">
        Hide containing folder
      </p>
      <div className="max-h-[320px] overflow-auto py-1">
        {parents.length === 0 && (
          <p className="px-3 py-2 text-xs text-text-muted">
            This file isn't in a folder we can resolve.
          </p>
        )}

        {parents.length > 0 && isLoading && (
          <div className="flex items-center gap-2 px-3 py-2 text-xs text-text-faint">
            <Spinner className="h-3 w-3" />
            Resolving folder hierarchy…
          </div>
        )}

        {allFailed && !isLoading && (
          <p className="px-3 py-2 text-xs text-text-muted">
            Couldn't resolve the folder hierarchy.{" "}
            <button
              type="button"
              className="text-accent underline-offset-2 hover:underline"
              onClick={() => parents.forEach((_, i) => ancestorQueries[i]?.refetch())}
            >
              Retry
            </button>
          </p>
        )}

        {!isLoading &&
          parents.map((parentId, i) => {
            const q = ancestorQueries[i];
            if (!q) return null;

            // If a single direct parent failed, render a fallback minimal row
            const chain =
              q.data?.chain ??
              (q.isError ? [{ id: parentId, name: parentId }] : []);

            if (chain.length === 0) return null;

            return (
              <div key={parentId} className={cn(i > 0 && "mt-1 border-t border-border pt-1")}>
                {parents.length > 1 && (
                  <p className="px-3 py-1 text-[10px] tracking-wide text-text-faint uppercase">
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
                      {/* Tree connector */}
                      {depth > 0 && (
                        <span
                          aria-hidden
                          className="-ml-3 flex-shrink-0 font-mono text-text-faint"
                        >
                          ↳
                        </span>
                      )}
                      <FolderGlyph filled={isImmediate} />
                      <span className="flex-1 truncate" title={folder.name}>
                        {folder.name}
                      </span>
                      {isPending ? (
                        <Spinner className="h-3 w-3 text-text-faint" />
                      ) : (
                        <span className="text-[10px] text-text-faint opacity-0 group-hover:opacity-100">
                          Hide
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            );
          })}
      </div>
      <p className="border-t border-border px-3 py-1.5 text-[10px] leading-snug text-text-faint">
        Hides the folder and everything inside it. Files in your Drive are not modified.
      </p>
    </Panel>
  );
}

interface PanelProps {
  children: React.ReactNode;
  anchorRef: React.RefObject<HTMLElement | null>;
}

const Panel = forwardRef<HTMLDivElement, PanelProps>(function Panel({ children, anchorRef }, ref) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [mounted, setMounted] = useState(false);

  // Render into document.body via a portal so the panel escapes:
  //  • any ancestor with `overflow: hidden` (the tile's rounded clip), and
  //  • any ancestor with `transform`/`filter` (the tile's hover scale) that
  //    would otherwise become the containing block for `position: fixed`.
  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!mounted) return;
    const wrap = wrapRef.current;
    const anchor = anchorRef.current;
    if (!wrap || !anchor) return;
    const reposition = () => {
      const a = anchor.getBoundingClientRect();
      const w = wrap.getBoundingClientRect();
      let top = a.bottom + 6;
      let left = a.right - w.width;
      if (top + w.height > window.innerHeight - 8) top = a.top - w.height - 6;
      if (left < 8) left = 8;
      if (left + w.width > window.innerWidth - 8) left = window.innerWidth - w.width - 8;
      wrap.style.top = `${Math.round(top)}px`;
      wrap.style.left = `${Math.round(left)}px`;
    };
    reposition();
    // ResizeObserver: if the panel grows after data loads, re-clamp.
    const ro = new ResizeObserver(reposition);
    ro.observe(wrap);
    window.addEventListener("resize", reposition);
    window.addEventListener("scroll", reposition, true);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", reposition);
      window.removeEventListener("scroll", reposition, true);
    };
  }, [anchorRef, mounted]);

  if (!mounted || typeof document === "undefined") return null;

  return createPortal(
    <div
      ref={(node) => {
        wrapRef.current = node;
        if (typeof ref === "function") ref(node);
        else if (ref) (ref as React.MutableRefObject<HTMLDivElement | null>).current = node;
      }}
      role="menu"
      className="fixed z-[60] w-72 rounded-[var(--radius-md)] border border-border bg-surface shadow-[var(--shadow-elevated)]"
      style={{ top: -9999, left: -9999 }}
      onClick={(e) => e.stopPropagation()}
    >
      {children}
    </div>,
    document.body,
  );
});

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

"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";

import { api } from "@/lib/api/client";
import { cn } from "@/lib/utils/cn";
import { CreateWorkspaceDialog } from "./CreateWorkspaceDialog";
import { Spinner } from "@/components/ui/Spinner";
import type { WorkspaceDTO } from "@/lib/api/types";

/**
 * Toolbar dropdown that lets the user pick the active workspace and create
 * new ones. Workspaces are first-class objects with their own scope,
 * exclusions, and favorites — switching is instant because files are
 * already global in the index.
 */
export function WorkspaceSwitcher() {
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ["workspaces"],
    queryFn: ({ signal }) => api.listWorkspaces(signal),
    staleTime: 30_000,
  });

  const activate = useMutation({
    mutationFn: (id: string) => api.activateWorkspace(id),
    onSuccess: (ws) => {
      qc.invalidateQueries({ queryKey: ["workspaces"] });
      qc.invalidateQueries({ queryKey: ["files"] });
      qc.invalidateQueries({ queryKey: ["exclusions"] });
      qc.invalidateQueries({ queryKey: ["sync-status"] });
      toast.success(`Switched to "${ws.name}"`);
      setOpen(false);
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to switch workspace");
    },
  });

  const active = data?.items.find((w) => w.isActive);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        className={cn(
          "border-border bg-surface inline-flex h-8 items-center gap-1.5 rounded-[var(--radius-md)] border px-2.5 text-xs font-medium",
          "text-text hover:bg-surface-2",
          "max-w-[180px]",
        )}
        title={active ? `Workspace: ${active.name}` : "Workspaces"}
      >
        <WorkspaceGlyph />
        <span className="truncate">{isLoading ? "—" : (active?.name ?? "Workspace")}</span>
        <ChevronDown />
      </button>

      {open && (
        <SwitcherPanel
          anchorRef={buttonRef}
          items={data?.items ?? []}
          onSelect={(id) => activate.mutate(id)}
          activatingId={
            activate.isPending ? ((activate.variables as string | undefined) ?? null) : null
          }
          onClose={() => setOpen(false)}
          onCreateNew={() => {
            setOpen(false);
            setCreateOpen(true);
          }}
        />
      )}

      <CreateWorkspaceDialog open={createOpen} onClose={() => setCreateOpen(false)} />
    </>
  );
}

interface PanelProps {
  anchorRef: React.RefObject<HTMLElement | null>;
  items: WorkspaceDTO[];
  onSelect: (id: string) => void;
  activatingId: string | null;
  onClose: () => void;
  onCreateNew: () => void;
}

function SwitcherPanel({
  anchorRef,
  items,
  onSelect,
  activatingId,
  onClose,
  onCreateNew,
}: PanelProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!mounted) return;
    const wrap = ref.current;
    const anchor = anchorRef.current;
    if (!wrap || !anchor) return;
    const reposition = () => {
      const a = anchor.getBoundingClientRect();
      const w = wrap.getBoundingClientRect();
      let top = a.bottom + 6;
      let left = a.left;
      if (top + w.height > window.innerHeight - 8) top = a.top - w.height - 6;
      if (left + w.width > window.innerWidth - 8) left = window.innerWidth - w.width - 8;
      if (left < 8) left = 8;
      wrap.style.top = `${Math.round(top)}px`;
      wrap.style.left = `${Math.round(left)}px`;
    };
    reposition();
    const ro = new ResizeObserver(reposition);
    ro.observe(wrap);
    window.addEventListener("resize", reposition);
    window.addEventListener("scroll", reposition, true);
    const onPointerDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (wrap.contains(t)) return;
      if (anchor.contains(t)) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKey);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", reposition);
      window.removeEventListener("scroll", reposition, true);
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKey);
    };
  }, [anchorRef, mounted, onClose]);

  if (!mounted || typeof document === "undefined") return null;

  return createPortal(
    <div
      ref={ref}
      role="menu"
      style={{ top: -9999, left: -9999 }}
      className="border-border bg-surface fixed z-[60] w-72 rounded-[var(--radius-md)] border shadow-[var(--shadow-elevated)]"
    >
      <p className="border-border text-text-faint border-b px-3 py-2 text-[10px] font-semibold tracking-[0.08em] uppercase">
        Workspaces
      </p>
      <ul className="max-h-[320px] overflow-auto py-1">
        {items.length === 0 && (
          <li className="text-text-muted px-3 py-2 text-xs">No workspaces yet.</li>
        )}
        {items.map((w) => (
          <li key={w.id}>
            <button
              type="button"
              onClick={() => onSelect(w.id)}
              disabled={w.isActive || activatingId === w.id}
              className={cn(
                "flex w-full items-start gap-2 px-3 py-2 text-left text-sm",
                w.isActive ? "bg-surface-2 cursor-default" : "hover:bg-surface-2",
              )}
            >
              <WorkspaceGlyph filled={w.isActive} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="text-text truncate font-medium">{w.name}</span>
                  {w.isActive && (
                    <span className="bg-accent/20 text-accent rounded-[var(--radius-sm)] px-1 py-0.5 text-[9px] font-medium tracking-wide uppercase">
                      Active
                    </span>
                  )}
                </div>
                <div className="text-text-faint mt-0.5 truncate font-mono text-[10px] tabular-nums">
                  {w.scopeMode === "all" ? "All Drive" : (w.scopeFolderName ?? w.scopeFolderId)} ·{" "}
                  {w.fileCount.toLocaleString()} files
                </div>
              </div>
              {activatingId === w.id && <Spinner className="text-text-faint h-3 w-3" />}
            </button>
          </li>
        ))}
      </ul>
      <div className="border-border border-t p-1">
        <button
          type="button"
          onClick={onCreateNew}
          className="text-text-muted hover:bg-surface-2 hover:text-text flex w-full items-center gap-2 rounded-[var(--radius-sm)] px-3 py-2 text-left text-sm"
        >
          <PlusIcon />
          Add workspace…
        </button>
      </div>
    </div>,
    document.body,
  );
}

function WorkspaceGlyph({ filled = false }: { filled?: boolean }) {
  return (
    <svg
      width="14"
      height="14"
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
function ChevronDown() {
  return (
    <svg width="10" height="10" viewBox="0 0 12 12" className="text-text-faint">
      <path
        d="M2 4l4 4 4-4"
        stroke="currentColor"
        strokeWidth="1.5"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
function PlusIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12">
      <path d="M6 2v8M2 6h8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";

import { api } from "@/lib/api/client";
import { cn } from "@/lib/utils/cn";
import { Spinner } from "@/components/ui/Spinner";
import { AddExclusionDialog } from "./AddExclusionDialog";

/**
 * Left rail.
 *
 * Currently houses one section ("Excluded folders"). Designed so additional
 * sections can be slotted in later (filters, saved views, tags) without
 * reshuffling layout.
 *
 * Collapsible:
 *   - md+ (≥768px): expanded inline, ~260px wide
 *   - <md: hidden by default, toggled via the toolbar button (handled in the
 *     gallery layout)
 */

export interface SidebarProps {
  /** Whether the rail is currently expanded. */
  open: boolean;
  /** Called when the user clicks a "close" affordance (mobile drawer). */
  onClose: () => void;
}

export function Sidebar({ open, onClose }: SidebarProps) {
  const [addOpen, setAddOpen] = useState(false);
  const qc = useQueryClient();

  const exclusions = useQuery({
    queryKey: ["exclusions"],
    queryFn: ({ signal }) => api.listExclusions(signal),
    staleTime: 60_000,
  });

  const removeMutation = useMutation({
    mutationFn: (folderId: string) => api.removeExclusion(folderId),
    onSuccess: (_data, folderId) => {
      // Optimistic-ish: drop from cache immediately, then revalidate
      qc.setQueryData(["exclusions"], (prev: { items: typeof exclusions.data extends { items: infer I } ? I : never } | undefined) => {
        if (!prev) return prev;
        return { items: (prev.items as Array<{ id: string }>).filter((e) => e.id !== folderId) };
      });
      qc.invalidateQueries({ queryKey: ["exclusions"] });
      qc.invalidateQueries({ queryKey: ["files"] });
      toast.success("Folder restored to gallery");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to remove exclusion");
    },
  });

  const items = exclusions.data?.items ?? [];

  return (
    <>
      <aside
        className={cn(
          "flex flex-col border-r border-border bg-surface",
          // Stick directly under the 3.5rem-tall sticky toolbar so the rail
          // stays put while the gallery scrolls independently.
          "h-[calc(100dvh-3.5rem)] md:sticky md:top-14",
          "transition-[width,transform] duration-200 ease-out",
          // Width animates from 16rem (256px) → 0 on toggle
          open ? "md:w-64" : "md:w-0",
          // Mobile drawer overlay
          "fixed top-14 left-0 z-40 w-72 md:relative",
          open ? "translate-x-0" : "-translate-x-full md:translate-x-0",
          "overflow-hidden",
        )}
        aria-hidden={!open}
      >
        <div className="flex h-full min-w-64 flex-col overflow-y-auto">
          <Section
            title="Excluded folders"
            action={
              <button
                type="button"
                onClick={() => setAddOpen(true)}
                className="inline-flex h-6 items-center gap-1 rounded-[var(--radius-sm)] px-1.5 text-xs text-text-muted hover:bg-surface-2 hover:text-text"
              >
                <PlusIcon /> Add
              </button>
            }
          >
            {exclusions.isLoading && (
              <div className="flex items-center gap-2 px-3 py-2 text-xs text-text-faint">
                <Spinner className="h-3 w-3" /> Loading…
              </div>
            )}
            {!exclusions.isLoading && items.length === 0 && (
              <p className="px-3 py-2 text-xs leading-relaxed text-text-faint">
                Nothing excluded. Folders you exclude here are hidden from the gallery and its
                file count.
              </p>
            )}
            {items.length > 0 && (
              <ul className="flex flex-col gap-0.5 px-1">
                {items.map((item) => (
                  <li key={item.id}>
                    <div className="group flex items-center gap-1.5 rounded-[var(--radius-sm)] px-2 py-1.5 text-sm text-text hover:bg-surface-2">
                      <FolderGlyph />
                      <div className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate" title={item.name}>
                          {item.name}
                        </span>
                        {item.hiddenFileCount > 0 && (
                          <span className="font-mono text-[10px] tabular-nums text-text-faint">
                            {item.hiddenFileCount.toLocaleString()} hidden
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        aria-label={`Remove exclusion for ${item.name}`}
                        title="Remove"
                        onClick={() => removeMutation.mutate(item.id)}
                        disabled={removeMutation.isPending}
                        className="opacity-0 transition-opacity duration-150 hover:text-danger group-hover:opacity-100"
                      >
                        <TrashIcon />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <div className="mt-auto border-t border-border px-3 py-2 text-[10px] text-text-faint">
            Hides files from the gallery only — nothing in your Drive is touched.
          </div>
        </div>
      </aside>

      {/* Mobile backdrop */}
      {open && (
        <button
          type="button"
          aria-label="Close sidebar"
          onClick={onClose}
          className="fixed inset-0 top-14 z-30 bg-black/40 backdrop-blur-sm md:hidden"
        />
      )}

      <AddExclusionDialog open={addOpen} onClose={() => setAddOpen(false)} />
    </>
  );
}

function Section({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1 pt-3">
      <div className="flex items-center justify-between gap-2 px-3 py-1">
        <h3 className="text-[10px] font-semibold tracking-[0.08em] text-text-faint uppercase">
          {title}
        </h3>
        {action}
      </div>
      <div>{children}</div>
    </div>
  );
}

function FolderGlyph() {
  return (
    <svg width="13" height="13" viewBox="0 0 14 14" className="flex-shrink-0 text-text-faint">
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

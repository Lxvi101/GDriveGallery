"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

import { AddExclusionDialog } from "./AddExclusionDialog";
import { CacheSection } from "./CacheSection";
import { ExcludedFoldersSection } from "./ExcludedFoldersSection";
import { FavoritesSection } from "./FavoritesSection";
import { WorkspacesSection } from "./WorkspacesSection";
import { cn } from "@/lib/utils/cn";

export interface SidebarProps {
  open: boolean;
  onClose: () => void;
}

/**
 * Left rail.
 *
 * Layout shape:
 *   <aside>                                  ← sticks under the toolbar
 *     <header>                               ← static title row
 *     <div class="overflow-y-auto flex-1">   ← INDEPENDENT scroll surface
 *       sections…                            ← scrolls inside the rail,
 *                                             never with the page
 *     </div>
 *
 * The inner scroll container is reset to its top whenever the sidebar
 * opens, so users always see "Workspaces" first regardless of where they
 * left the page scroll. (Previous bug: sections appeared scrolled-out
 * because the sidebar had no scroll boundary of its own.)
 */
export function Sidebar({ open, onClose }: SidebarProps) {
  const [addExclusionOpen, setAddExclusionOpen] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  // On every open transition, reset the inner scroll position. Using a
  // layout effect would also work; useEffect is fine since the visual
  // change is instantaneous either way.
  useEffect(() => {
    if (open && scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
  }, [open]);

  return (
    <>
      <aside
        className={cn(
          "flex flex-col border-r border-border bg-surface",
          // Stick directly under the 3.5rem-tall sticky toolbar; height is
          // capped to the viewport-minus-toolbar so the inner div can own
          // its own scroll axis.
          "h-[calc(100dvh-3.5rem)] md:sticky md:top-14",
          "transition-[width,transform] duration-200 ease-out",
          // md+ width animates between 0 and 17rem
          open ? "md:w-[17rem]" : "md:w-0",
          // Mobile drawer overlay
          "fixed top-14 left-0 z-40 w-[18rem]",
          open ? "translate-x-0" : "-translate-x-full md:translate-x-0",
          "overflow-hidden",
        )}
        aria-hidden={!open}
        aria-label="Library sidebar"
      >
        <div className="flex min-w-[17rem] flex-col" style={{ height: "100%" }}>
          <header className="border-b border-border px-3 py-2.5">
            <p className="text-[10px] font-semibold tracking-[0.08em] text-text-faint uppercase">
              Library
            </p>
          </header>

          <div
            ref={scrollRef}
            className="flex-1 overflow-y-auto overscroll-contain"
            // `overscroll-contain` keeps mouse-wheel scroll inside the rail
            // when it reaches its edges instead of bubbling up to the page.
          >
            <WorkspacesSection />
            <FavoritesSection />
            <ExcludedFoldersSection onAddRequest={() => setAddExclusionOpen(true)} />
            <CacheSection />

            <div className="px-3 pt-2 pb-4 text-[10px] leading-snug text-text-faint">
              Workspaces, exclusions, and favorites are stored locally. Nothing in your Drive is
              modified.
            </div>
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

      <AddExclusionDialog open={addExclusionOpen} onClose={() => setAddExclusionOpen(false)} />
    </>
  );
}

/** Standard styled section wrapper used by every sidebar section. */
export function SidebarSection({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="border-b border-border/60 py-2 last:border-b-0">
      <header className="flex items-center justify-between gap-2 px-3 py-1">
        <h3 className="text-[10px] font-semibold tracking-[0.08em] text-text-faint uppercase">
          {title}
        </h3>
        {action}
      </header>
      <div>{children}</div>
    </section>
  );
}

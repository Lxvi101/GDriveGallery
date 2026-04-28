"use client";

import { useQuery } from "@tanstack/react-query";

import { api } from "@/lib/api/client";
import { useGalleryFilters } from "@/components/grid/Toolbar";
import { SidebarSection } from "./Sidebar";
import { cn } from "@/lib/utils/cn";

/**
 * Sidebar section: shows the favorite count for the active workspace and a
 * one-click toggle that funnels through the same `favoritesOnly` URL state
 * as the toolbar button.
 */
export function FavoritesSection() {
  const { filters, setFavoritesOnly } = useGalleryFilters();
  const { data } = useQuery({
    queryKey: ["workspaces"],
    queryFn: ({ signal }) => api.listWorkspaces(signal),
    staleTime: 30_000,
  });
  const active = data?.items.find((w) => w.isActive);
  const count = active?.favoriteCount ?? 0;
  const on = filters.favoritesOnly === true;

  return (
    <SidebarSection title="Filters">
      <button
        type="button"
        onClick={() => setFavoritesOnly(!on)}
        className={cn(
          "mx-1 flex w-[calc(100%-0.5rem)] items-center gap-2 rounded-[var(--radius-sm)] px-2 py-1.5 text-sm",
          on ? "bg-surface-2 text-text" : "text-text-muted hover:bg-surface-2 hover:text-text",
        )}
        aria-pressed={on}
      >
        <StarGlyph filled={on} />
        <span className="flex-1 text-left">Favorites</span>
        <span className="font-mono text-[10px] tabular-nums text-text-faint">{count}</span>
      </button>
    </SidebarSection>
  );
}

function StarGlyph({ filled }: { filled: boolean }) {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 14 14"
      fill={filled ? "currentColor" : "none"}
      className={cn("flex-shrink-0", filled ? "text-amber-400" : "text-text-faint")}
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

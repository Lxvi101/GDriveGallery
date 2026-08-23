"use client";

import { useQuery } from "@tanstack/react-query";
import { parseAsBoolean, parseAsString, parseAsStringEnum, useQueryState } from "nuqs";
import { useEffect, useMemo, useState } from "react";

import { api } from "@/lib/api/client";
import { useTheme } from "@/components/providers/ThemeProvider";
import { useZoomContext } from "@/components/providers/ZoomProvider";
import { WorkspaceSwitcher } from "@/components/workspace/WorkspaceSwitcher";
import { useSidebar } from "@/components/sidebar/SidebarContext";
import { Segmented } from "@/components/ui/Segmented";
import { IconButton } from "@/components/ui/IconButton";
import { Spinner } from "@/components/ui/Spinner";
import { cn } from "@/lib/utils/cn";
import { debounce } from "@/lib/utils/debounce";
import type { GalleryFilters, MediaKind, SortDirection, SortKey } from "@/lib/api/types";

const KIND_OPTIONS = [
  { value: "all", label: "All" },
  { value: "image", label: "Images" },
  { value: "video", label: "Videos" },
] as const;

type KindOpt = (typeof KIND_OPTIONS)[number]["value"];

const SORT_OPTIONS: Array<{ value: `${SortKey}:${SortDirection}`; label: string }> = [
  { value: "modifiedTime:desc", label: "Recently modified" },
  { value: "modifiedTime:asc", label: "Oldest first" },
  { value: "createdTime:desc", label: "Recently uploaded" },
  { value: "name:asc", label: "Name A → Z" },
  { value: "name:desc", label: "Name Z → A" },
];

/** URL-driven filter state shared between the toolbar, sidebar and gallery. */
export function useGalleryFilters(): {
  filters: GalleryFilters;
  setKind: (k: KindOpt) => void;
  setSort: (s: `${SortKey}:${SortDirection}`) => void;
  setQ: (q: string) => void;
  setFavoritesOnly: (v: boolean) => void;
} {
  const [kind, setKindState] = useQueryState(
    "kind",
    parseAsStringEnum<KindOpt>(["all", "image", "video"]).withDefault("all"),
  );
  const [sort, setSortState] = useQueryState(
    "sort",
    parseAsString.withDefault("modifiedTime:desc"),
  );
  const [q, setQState] = useQueryState("q", parseAsString.withDefault(""));
  const [fav, setFavState] = useQueryState("fav", parseAsBoolean.withDefault(false));

  const filters = useMemo<GalleryFilters>(() => {
    const [sortKey, dir] = sort.split(":") as [SortKey, SortDirection];
    return {
      ...(kind !== "all" ? { kind: kind as MediaKind } : {}),
      sort: sortKey,
      dir,
      ...(q.trim() ? { q: q.trim() } : {}),
      ...(fav ? { favoritesOnly: true } : {}),
    };
  }, [kind, sort, q, fav]);

  return {
    filters,
    setKind: (k) => void setKindState(k),
    setSort: (s) => void setSortState(s),
    setQ: (s) => void setQState(s),
    setFavoritesOnly: (v) => void setFavState(v),
  };
}

export function Toolbar({ totalKnown }: { totalKnown?: number }) {
  const { filters, setKind, setSort, setQ, setFavoritesOnly } = useGalleryFilters();
  const [searchInput, setSearchInput] = useState<string>(filters.q ?? "");
  const { theme, toggle: toggleTheme } = useTheme();
  const sidebar = useSidebar();
  const zoom = useZoomContext();

  const debouncedSetQ = useMemo(() => debounce((v: string) => setQ(v), 300), [setQ]);

  useEffect(() => {
    debouncedSetQ(searchInput);
  }, [searchInput, debouncedSetQ]);

  const auth = useQuery({
    queryKey: ["auth-status"],
    queryFn: ({ signal }) => api.authStatus(signal),
    staleTime: 60_000,
  });

  const sync = useQuery({
    queryKey: ["sync-status"],
    queryFn: ({ signal }) => api.syncStatus(signal),
    refetchInterval: 5_000,
  });

  return (
    <div className="border-border bg-bg/85 sticky top-0 z-30 border-b backdrop-blur-md">
      <div className="flex items-center gap-2 px-3 py-2.5">
        <IconButton
          aria-label={sidebar.open ? "Hide sidebar" : "Show sidebar"}
          title={sidebar.open ? "Hide sidebar" : "Show sidebar"}
          onClick={sidebar.toggle}
        >
          <SidebarIcon open={sidebar.open} />
        </IconButton>

        <div className="flex items-center gap-2 text-sm font-medium tracking-tight">
          <Logo />
          <span className="hidden sm:inline">Gallery</span>
        </div>

        {/* Workspace switcher — owns its own dropdown + create dialog */}
        <WorkspaceSwitcher />

        <div className="hidden items-center gap-2 md:flex">
          <Segmented
            ariaLabel="Filter by media type"
            value={(filters.kind ?? "all") as KindOpt}
            onChange={(v) => setKind(v)}
            options={KIND_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
          />
          <FavoritesToggle
            active={filters.favoritesOnly === true}
            onToggle={() => setFavoritesOnly(!(filters.favoritesOnly === true))}
          />
          <SortSelect
            value={`${filters.sort}:${filters.dir}` as `${SortKey}:${SortDirection}`}
            onChange={setSort}
          />
        </div>

        <div className="flex flex-1 items-center justify-center px-2">
          <div className="relative w-full max-w-md">
            <SearchIcon className="text-text-faint pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2" />
            <input
              type="search"
              placeholder="Search by name…"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="border-border bg-surface placeholder:text-text-faint focus:border-accent h-8 w-full rounded-[var(--radius-md)] border pr-2 pl-8 text-sm focus:outline-none"
              aria-label="Search files"
            />
          </div>
        </div>

        <div className="text-text-muted flex items-center gap-1.5 text-xs">
          <ZoomControls />
          {sync.data && (
            <span className="hidden font-mono tabular-nums sm:inline">
              {totalKnown != null
                ? totalKnown.toLocaleString()
                : sync.data.totalFiles.toLocaleString()}{" "}
              files
            </span>
          )}
          {sync.data?.inFlight && <Spinner className="text-text-faint h-3 w-3" />}
          {auth.data?.email && (
            <span
              className="hidden max-w-[160px] truncate font-mono lg:inline"
              title={auth.data.email}
            >
              {auth.data.email}
            </span>
          )}
          <IconButton aria-label="Toggle theme" onClick={toggleTheme}>
            {theme === "dark" ? <SunIcon /> : <MoonIcon />}
          </IconButton>
        </div>
      </div>
    </div>
  );
}

function FavoritesToggle({ active, onToggle }: { active: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={active}
      aria-label="Show favorites only"
      title="Show favorites only"
      className={cn(
        "inline-flex h-8 items-center gap-1.5 rounded-[var(--radius-md)] border px-2.5 text-xs transition-colors",
        active
          ? "border-accent bg-accent/15 text-accent"
          : "border-border bg-surface text-text-muted hover:text-text",
      )}
    >
      <StarIcon filled={active} />
      <span className="hidden lg:inline">Favorites</span>
    </button>
  );
}

function ZoomControls() {
  const zoom = useZoomContext();
  return (
    <div className="hidden items-center gap-0.5 md:flex">
      <IconButton
        aria-label="Zoom out"
        title="Zoom out (⌘−)"
        onClick={zoom.zoomOut}
        disabled={!zoom.canZoomOut}
      >
        <ZoomOutIcon />
      </IconButton>
      <IconButton
        aria-label="Zoom in"
        title="Zoom in (⌘+)"
        onClick={zoom.zoomIn}
        disabled={!zoom.canZoomIn}
      >
        <ZoomInIcon />
      </IconButton>
    </div>
  );
}

function SortSelect({
  value,
  onChange,
}: {
  value: `${SortKey}:${SortDirection}`;
  onChange: (v: `${SortKey}:${SortDirection}`) => void;
}) {
  return (
    <div className="relative">
      <select
        aria-label="Sort"
        value={value}
        onChange={(e) => onChange(e.target.value as `${SortKey}:${SortDirection}`)}
        className="border-border bg-surface text-text focus:border-accent h-8 appearance-none rounded-[var(--radius-md)] border pr-7 pl-3 text-xs focus:outline-none"
      >
        {SORT_OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <ChevronDown className="text-text-faint pointer-events-none absolute top-1/2 right-2 h-3 w-3 -translate-y-1/2" />
    </div>
  );
}

function Logo() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" className="text-accent">
      <path
        d="M3 5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5z"
        stroke="currentColor"
        strokeWidth="1.5"
        fill="none"
      />
      <path
        d="M3 13l3-3 3 3 3-3 5 5"
        stroke="currentColor"
        strokeWidth="1.5"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="13" cy="7" r="1.5" fill="currentColor" />
    </svg>
  );
}

function SearchIcon({ className }: { className?: string }) {
  return (
    <svg className={className} width="16" height="16" viewBox="0 0 16 16">
      <circle cx="7" cy="7" r="5" stroke="currentColor" strokeWidth="1.5" fill="none" />
      <path d="M11 11l3 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function ChevronDown({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 12 12">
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

function SunIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24">
      <circle cx="12" cy="12" r="4" stroke="currentColor" strokeWidth="1.5" fill="none" />
      <path
        d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}
function MoonIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24">
      <path
        d="M21 13a9 9 0 1 1-10-10 7 7 0 0 0 10 10z"
        stroke="currentColor"
        strokeWidth="1.5"
        fill="none"
        strokeLinejoin="round"
      />
    </svg>
  );
}
function SidebarIcon({ open }: { open: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
      <rect
        x="1.5"
        y="2.5"
        width="13"
        height="11"
        rx="1.5"
        stroke="currentColor"
        strokeWidth="1.2"
      />
      <line x1="6" y1="2.5" x2="6" y2="13.5" stroke="currentColor" strokeWidth="1.2" />
      <rect
        x="1.5"
        y="2.5"
        width="4.5"
        height="11"
        rx="1.5"
        fill={open ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth="1.2"
        opacity={open ? 0.18 : 1}
      />
    </svg>
  );
}
function StarIcon({ filled }: { filled: boolean }) {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill={filled ? "currentColor" : "none"}>
      <path
        d="M7 1.2l1.85 3.75 4.15.6-3 2.92.7 4.13L7 10.7l-3.7 1.95.7-4.13-3-2.92 4.15-.6L7 1.2z"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
    </svg>
  );
}
function ZoomInIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
      <circle cx="7" cy="7" r="5" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M11 11l3.5 3.5M5 7h4M7 5v4"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}
function ZoomOutIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
      <circle cx="7" cy="7" r="5" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M11 11l3.5 3.5M5 7h4"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

"use client";

import { useQuery } from "@tanstack/react-query";
import { parseAsString, parseAsStringEnum, useQueryState } from "nuqs";
import { useEffect, useMemo, useState } from "react";

import { api } from "@/lib/api/client";
import { useTheme } from "@/components/providers/ThemeProvider";
import { useSidebar } from "@/components/sidebar/SidebarContext";
import { Segmented } from "@/components/ui/Segmented";
import { IconButton } from "@/components/ui/IconButton";
import { Spinner } from "@/components/ui/Spinner";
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

export function useGalleryFilters(): {
  filters: GalleryFilters;
  setKind: (k: KindOpt) => void;
  setSort: (s: `${SortKey}:${SortDirection}`) => void;
  setQ: (q: string) => void;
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

  const filters = useMemo<GalleryFilters>(() => {
    const [sortKey, dir] = (sort.split(":") as [SortKey, SortDirection]);
    return {
      ...(kind !== "all" ? { kind: kind as MediaKind } : {}),
      sort: sortKey,
      dir,
      ...(q.trim() ? { q: q.trim() } : {}),
    };
  }, [kind, sort, q]);

  return {
    filters,
    setKind: (k) => void setKindState(k),
    setSort: (s) => void setSortState(s),
    setQ: (s) => void setQState(s),
  };
}

export function Toolbar({ totalKnown }: { totalKnown?: number }) {
  const { filters, setKind, setSort, setQ } = useGalleryFilters();
  const [searchInput, setSearchInput] = useState<string>(filters.q ?? "");
  const { theme, toggle: toggleTheme } = useTheme();
  const sidebar = useSidebar();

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
    <div className="sticky top-0 z-30 border-b border-border bg-bg/85 backdrop-blur-md">
      <div className="flex items-center gap-3 px-4 py-3">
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

        <div className="hidden items-center gap-3 sm:flex">
          <Segmented
            ariaLabel="Filter by media type"
            value={(filters.kind ?? "all") as KindOpt}
            onChange={(v) => setKind(v)}
            options={KIND_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
          />

          <SortSelect
            value={`${filters.sort}:${filters.dir}` as `${SortKey}:${SortDirection}`}
            onChange={setSort}
          />
        </div>

        <div className="flex flex-1 items-center justify-center px-2">
          <div className="relative w-full max-w-md">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-text-faint" />
            <input
              type="search"
              placeholder="Search by name…"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="h-8 w-full rounded-[var(--radius-md)] border border-border bg-surface pr-2 pl-8 text-sm placeholder:text-text-faint focus:border-accent focus:outline-none"
              aria-label="Search files"
            />
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs text-text-muted">
          {sync.data && (
            <span className="hidden font-mono tabular-nums sm:inline">
              {totalKnown != null ? totalKnown.toLocaleString() : sync.data.totalFiles.toLocaleString()} files
            </span>
          )}
          {sync.data?.inFlight && <Spinner className="h-3 w-3 text-text-faint" />}
          {auth.data?.email && (
            <span
              className="hidden max-w-[160px] truncate font-mono md:inline"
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
        className="h-8 appearance-none rounded-[var(--radius-md)] border border-border bg-surface pr-7 pl-3 text-xs text-text focus:border-accent focus:outline-none"
      >
        {SORT_OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute top-1/2 right-2 h-3 w-3 -translate-y-1/2 text-text-faint" />
    </div>
  );
}

function Logo() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" className="text-accent">
      <path d="M3 5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5z" stroke="currentColor" strokeWidth="1.5" fill="none" />
      <path d="M3 13l3-3 3 3 3-3 5 5" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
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
      <path d="M2 4l4 4 4-4" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function SunIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24">
      <circle cx="12" cy="12" r="4" stroke="currentColor" strokeWidth="1.5" fill="none" />
      <path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}
function MoonIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24">
      <path d="M21 13a9 9 0 1 1-10-10 7 7 0 0 0 10 10z" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinejoin="round" />
    </svg>
  );
}
function SidebarIcon({ open }: { open: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
      <rect x="1.5" y="2.5" width="13" height="11" rx="1.5" stroke="currentColor" strokeWidth="1.2" />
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

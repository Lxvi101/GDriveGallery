"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import { useMemo } from "react";

import { api } from "@/lib/api/client";
import type { FileDTO, GalleryFilters } from "@/lib/api/types";

/**
 * Cursor-paginated infinite query over `/api/files`.
 *
 * Returns both the raw infinite-query result AND a flattened, deduped
 * `items` array — most consumers only need the latter.
 */
export function useInfiniteFiles(filters: GalleryFilters) {
  const query = useInfiniteQuery({
    // Include favoritesOnly in the key so toggling forces a fresh page set
    // instead of polluting an already-cached "all files" infinite list.
    queryKey: ["files", filters],
    queryFn: ({ pageParam, signal }) =>
      api.files(
        {
          ...filters,
          ...(pageParam ? { cursor: pageParam } : {}),
          limit: 80,
        },
        signal,
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    staleTime: 30_000,
    gcTime: 5 * 60_000,
  });

  const items = useMemo<FileDTO[]>(() => {
    if (!query.data) return [];
    const seen = new Set<string>();
    const out: FileDTO[] = [];
    for (const page of query.data.pages) {
      for (const it of page.items) {
        if (!seen.has(it.id)) {
          seen.add(it.id);
          out.push(it);
        }
      }
    }
    return out;
  }, [query.data]);

  const total = query.data?.pages[0]?.total ?? 0;

  return {
    ...query,
    items,
    total,
  };
}

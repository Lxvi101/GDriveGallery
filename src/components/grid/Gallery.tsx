"use client";

import { useWindowVirtualizer } from "@tanstack/react-virtual";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { useGalleryFilters } from "@/components/grid/Toolbar";
import { useZoomContext } from "@/components/providers/ZoomProvider";
import { useInfiniteFiles } from "@/lib/hooks/useInfiniteFiles";
import { ApiError } from "@/lib/api/client";
import { layoutTiles, pickTargetHeight, type LayoutChunk } from "@/components/grid/layout";
import { MediaTile } from "@/components/grid/MediaTile";
import { EmptyState } from "@/components/grid/EmptyState";
import { Spinner } from "@/components/ui/Spinner";

const GAP = 8;

/**
 * The full gallery surface.
 *
 * Pipeline:
 *  1. URL filters → useInfiniteFiles → flat `items` array (deduped)
 *  2. Items → layoutTiles(width) → ordered LayoutChunks (each = ~12 rows)
 *  3. LayoutChunks → useWindowVirtualizer (variable-size, window scroll)
 *  4. Virtualizer renders only visible chunks; we render rows + tiles inside
 *  5. When the last chunk enters the viewport, fetch the next page
 */
export function Gallery() {
  const router = useRouter();
  const { filters } = useGalleryFilters();
  const containerRef = useRef<HTMLDivElement | null>(null);

  // Track viewport width (for layout) via ResizeObserver
  const [containerWidth, setContainerWidth] = useState<number>(0);
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const next = Math.floor(entry?.contentRect.width ?? 0);
      setContainerWidth((prev) => (Math.abs(prev - next) > 1 ? next : prev));
    });
    ro.observe(el);
    setContainerWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  const zoom = useZoomContext();
  // The zoom hook gives us a *user-chosen* target row height in CSS px.
  // We still soft-clamp by the viewport so phones never get desktop sizes.
  const baseline = pickTargetHeight(containerWidth);
  const targetHeight = Math.max(80, Math.min(zoom.targetHeight, baseline * 2));

  const {
    items,
    isLoading,
    isError,
    error,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    total,
  } = useInfiniteFiles(filters);

  // Layout
  const layout = useMemo(() => {
    return layoutTiles(items, {
      containerWidth: Math.max(0, containerWidth),
      targetHeight,
      gap: GAP,
    });
  }, [items, containerWidth, targetHeight]);

  const chunks = layout.chunks;

  // Virtualizer
  const offsetRef = useRef<number>(0);
  useEffect(() => {
    const recompute = () => {
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      offsetRef.current = window.scrollY + rect.top;
    };
    recompute();
    window.addEventListener("resize", recompute);
    return () => window.removeEventListener("resize", recompute);
  }, []);

  const virtualizer = useWindowVirtualizer({
    count: chunks.length,
    estimateSize: useCallback((i: number) => chunks[i]?.height ?? 300, [chunks]),
    overscan: 2,
    scrollMargin: offsetRef.current,
  });

  // Reset virtualizer measurements whenever the layout shape changes
  useEffect(() => {
    virtualizer.measure();
  }, [chunks.length, containerWidth, virtualizer]);

  // Auto-fetch next page when we get within ~1.5 viewports of the bottom
  const virtualItems = virtualizer.getVirtualItems();
  const lastIndex = virtualItems.length > 0 ? virtualItems[virtualItems.length - 1]!.index : -1;
  useEffect(() => {
    if (!hasNextPage || isFetchingNextPage) return;
    if (chunks.length === 0) return;
    if (lastIndex >= chunks.length - 2) {
      void fetchNextPage();
    }
  }, [lastIndex, chunks.length, hasNextPage, isFetchingNextPage, fetchNextPage]);

  // ---- States ----
  const apiError = error instanceof ApiError ? error : null;
  // Auth-expired during browsing → punt to setup
  useEffect(() => {
    if (apiError && (apiError.code === "AUTH_REQUIRED" || apiError.code === "AUTH_EXPIRED")) {
      router.replace("/setup");
    }
  }, [apiError, router]);

  if (
    isError &&
    apiError &&
    apiError.code !== "AUTH_REQUIRED" &&
    apiError.code !== "AUTH_EXPIRED"
  ) {
    return (
      <EmptyState
        title="Couldn't load files"
        description={apiError.message}
        action={
          <button
            type="button"
            onClick={() => location.reload()}
            className="text-accent text-sm underline-offset-2 hover:underline"
          >
            Retry
          </button>
        }
      />
    );
  }

  if (!isLoading && items.length === 0) {
    return (
      <EmptyState
        title="No media yet"
        description="Drop images or videos into your Drive — they'll appear here within a few seconds."
      />
    );
  }

  // ---- Render ----
  return (
    <div className="mx-auto max-w-[1800px] px-4 pt-4 pb-12">
      <div ref={containerRef} className="relative w-full">
        <div
          style={{
            height: virtualizer.getTotalSize(),
            position: "relative",
            width: "100%",
          }}
        >
          {virtualItems.map((vRow) => {
            const chunk = chunks[vRow.index];
            if (!chunk) return null;
            return (
              <div
                key={vRow.key}
                data-index={vRow.index}
                ref={virtualizer.measureElement}
                style={{
                  position: "absolute",
                  top: 0,
                  left: 0,
                  width: "100%",
                  transform: `translateY(${vRow.start - virtualizer.options.scrollMargin}px)`,
                }}
              >
                <ChunkView
                  chunk={chunk}
                  priority={vRow.index === 0}
                  onOpen={onOpenLightbox(router)}
                />
              </div>
            );
          })}
        </div>

        {/* Footer: loading / end */}
        <div className="text-text-faint mt-6 flex items-center justify-center text-xs">
          {isFetchingNextPage && (
            <span className="inline-flex items-center gap-2">
              <Spinner className="h-3 w-3" /> Loading more…
            </span>
          )}
          {!hasNextPage && items.length > 0 && total > 0 && (
            <span>End of library — {total.toLocaleString()} items.</span>
          )}
        </div>
      </div>
    </div>
  );
}

function onOpenLightbox(router: ReturnType<typeof useRouter>) {
  return (id: string) => {
    const usp = new URLSearchParams(window.location.search);
    usp.set("id", id);
    router.push(`/?${usp.toString()}`, { scroll: false });
  };
}

function ChunkView({
  chunk,
  priority,
  onOpen,
}: {
  chunk: LayoutChunk;
  priority: boolean;
  onOpen: (id: string) => void;
}) {
  return (
    <div className="flex flex-col" style={{ gap: GAP }}>
      {chunk.rows.map((row, rIdx) => (
        <div
          key={`${chunk.startRowIndex}-${rIdx}`}
          className="relative w-full"
          style={{ height: row.height }}
        >
          {row.tiles.map((t) => (
            <div
              key={t.file.id}
              className="absolute top-0"
              style={{ left: t.x, width: t.width, height: t.height }}
            >
              <MediaTile
                file={t.file}
                width={t.width}
                height={t.height}
                priority={priority && rIdx < 2}
                onOpen={onOpen}
              />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

"use client";

import { useQueryClient, type InfiniteData } from "@tanstack/react-query";
import { useEffect, useRef } from "react";

import type { DriveEvent, FileDTO, FilesPage } from "@/lib/api/types";

/**
 * Subscribe to /api/events SSE.
 *
 * - Patches the react-query cache for `['files', filters]` queries:
 *    * `upsert` → merge into the FIRST page (most-recent), dedupe by id
 *    * `delete` → remove from every page, decrement `total`
 *
 * - Reconnects with backoff (1s → 30s) on errors.
 * - Pauses on `visibilitychange === hidden` to save bandwidth.
 *
 * Mounted exactly once at the app root by `<SSEProvider>`.
 */
export function useDriveEvents(onEvent?: (e: DriveEvent) => void): void {
  const qc = useQueryClient();
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;

  useEffect(() => {
    let es: EventSource | null = null;
    let backoffMs = 1000;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let stopped = false;

    const connect = () => {
      if (stopped) return;
      es = new EventSource("/api/events");

      es.addEventListener("upsert", (raw) => {
        try {
          const data = JSON.parse((raw as MessageEvent).data) as DriveEvent;
          if (data.type !== "upsert") return;
          mergeUpserts(qc, data.files);
          onEventRef.current?.(data);
        } catch {
          /* malformed event — ignore */
        }
      });

      es.addEventListener("delete", (raw) => {
        try {
          const data = JSON.parse((raw as MessageEvent).data) as DriveEvent;
          if (data.type !== "delete") return;
          applyDeletes(qc, data.ids);
          onEventRef.current?.(data);
        } catch {
          /* malformed */
        }
      });

      es.addEventListener("invalidate", (raw) => {
        try {
          const data = JSON.parse((raw as MessageEvent).data) as DriveEvent;
          if (data.type !== "invalidate") return;
          // Selectively invalidate based on scope so we don't blow away unrelated caches.
          if (data.scope === "files" || data.scope === "all") {
            qc.invalidateQueries({ queryKey: ["files"] });
            qc.invalidateQueries({ queryKey: ["sync-status"] });
            qc.invalidateQueries({ queryKey: ["workspaces"] });
            qc.invalidateQueries({ queryKey: ["cache-stats"] });
          }
          if (data.scope === "exclusions" || data.scope === "all") {
            qc.invalidateQueries({ queryKey: ["exclusions"] });
          }
          onEventRef.current?.(data);
        } catch {
          /* malformed */
        }
      });

      es.onopen = () => {
        backoffMs = 1000; // reset
      };

      es.onerror = () => {
        es?.close();
        es = null;
        if (stopped) return;
        if (reconnectTimer) clearTimeout(reconnectTimer);
        reconnectTimer = setTimeout(connect, backoffMs);
        backoffMs = Math.min(backoffMs * 2, 30_000);
      };
    };

    const onVisibility = () => {
      if (document.hidden) {
        es?.close();
        es = null;
      } else if (!es) {
        connect();
      }
    };

    document.addEventListener("visibilitychange", onVisibility);
    connect();

    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", onVisibility);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      es?.close();
      es = null;
    };
  }, [qc]);
}

function mergeUpserts(qc: ReturnType<typeof useQueryClient>, files: FileDTO[]): void {
  const incomingIds = new Set(files.map((f) => f.id));

  qc.setQueriesData<InfiniteData<FilesPage> | undefined>({ queryKey: ["files"] }, (data) => {
    if (!data) return data;
    // Remove any existing copies first (in case a file moved pages)
    const dedupedPages: FilesPage[] = data.pages.map((p) => ({
      ...p,
      items: p.items.filter((it) => !incomingIds.has(it.id)),
    }));

    // Re-attach to the first page; this is intentional: new uploads should
    // appear at the top of "Recently modified" sort, which is our default.
    if (dedupedPages.length === 0) {
      return { pages: [{ items: files, total: files.length }], pageParams: data.pageParams };
    }
    const first = dedupedPages[0]!;
    dedupedPages[0] = {
      ...first,
      items: [...files, ...first.items],
      total: first.total + files.length,
    };
    // keep `total` consistent across pages
    for (let i = 1; i < dedupedPages.length; i++) {
      dedupedPages[i] = { ...dedupedPages[i]!, total: dedupedPages[0]!.total };
    }
    return { ...data, pages: dedupedPages };
  });
}

function applyDeletes(qc: ReturnType<typeof useQueryClient>, ids: string[]): void {
  const set = new Set(ids);
  qc.setQueriesData<InfiniteData<FilesPage> | undefined>({ queryKey: ["files"] }, (data) => {
    if (!data) return data;
    let removed = 0;
    const pages: FilesPage[] = data.pages.map((p) => {
      const before = p.items.length;
      const items = p.items.filter((it) => !set.has(it.id));
      removed += before - items.length;
      return { ...p, items };
    });
    if (removed === 0) return data;
    const newTotal = Math.max(0, (pages[0]?.total ?? 0) - removed);
    for (let i = 0; i < pages.length; i++) pages[i] = { ...pages[i]!, total: newTotal };
    return { ...data, pages };
  });
}

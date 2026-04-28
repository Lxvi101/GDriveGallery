"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { api } from "@/lib/api/client";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Spinner";
import { formatBytes } from "@/lib/utils/formatBytes";
import { SidebarSection } from "./Sidebar";

/**
 * Sidebar section: thumbnail cache stats + clear actions.
 *
 * - "Clear orphans" drops cached thumbs for files no longer in the index
 *   (cheap, recommended after big Drive deletions).
 * - "Clear all" wipes everything; the warmer will re-populate from Drive.
 */
export function CacheSection() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ["cache-stats"],
    queryFn: ({ signal }) => api.cacheStats(signal),
    refetchInterval: 10_000,
  });

  const clear = useMutation({
    mutationFn: (mode: "all" | "orphans") => api.clearCache(mode),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["cache-stats"] });
      toast.success(
        res.entriesRemoved > 0
          ? `Removed ${res.entriesRemoved.toLocaleString()} thumbnails (${formatBytes(res.bytesRemoved)})`
          : "Nothing to remove",
      );
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to clear cache");
    },
  });

  return (
    <SidebarSection title="Cache">
      {isLoading && (
        <div className="flex items-center gap-2 px-3 py-2 text-xs text-text-faint">
          <Spinner className="h-3 w-3" /> Loading…
        </div>
      )}
      {data && (
        <div className="px-3 py-1 text-xs text-text-muted">
          <div className="flex items-baseline justify-between gap-2">
            <span>Disk size</span>
            <span className="font-mono tabular-nums text-text">{formatBytes(data.diskBytes)}</span>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span>Thumbnails</span>
            <span className="font-mono tabular-nums text-text">
              {data.totalEntries.toLocaleString()}
            </span>
          </div>
          {data.perSize.length > 0 && (
            <div className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-0.5 font-mono text-[10px] tabular-nums text-text-faint">
              {data.perSize.map((row) => (
                <div key={row.size} className="flex justify-between">
                  <span>{row.size}px</span>
                  <span>{row.entries.toLocaleString()}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="flex flex-wrap gap-1.5 px-3 pt-2 pb-1">
        <Button
          size="sm"
          variant="ghost"
          onClick={() => clear.mutate("orphans")}
          disabled={clear.isPending}
          className="!h-7 !px-2 !text-xs"
        >
          Clear orphans
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            if (
              confirm(
                "Clear ALL cached thumbnails? They will be re-generated automatically by the background warmer.",
              )
            ) {
              clear.mutate("all");
            }
          }}
          disabled={clear.isPending}
          className="!h-7 !px-2 !text-xs"
        >
          Clear all
        </Button>
        {clear.isPending && <Spinner className="h-3 w-3 self-center text-text-faint" />}
      </div>
    </SidebarSection>
  );
}

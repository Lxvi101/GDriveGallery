"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";

import type { DriveEvent } from "@/lib/api/types";
import { useDriveEvents } from "@/lib/hooks/useDriveEvents";

/**
 * Mounts the SSE subscription exactly once near the app root, and exposes a
 * polite live-region announcer for incoming events (a11y + ambient feedback).
 *
 * Coalesces bursts: if 5 events arrive in a 2s window, we collapse the toasts
 * into a single "X new files" notification instead of spamming.
 */
export function SSEProvider({ children }: { children: ReactNode }) {
  const [announcement, setAnnouncement] = useState<string>("");
  const upsertWindow = useRef({ count: 0, timer: null as ReturnType<typeof setTimeout> | null });
  const deleteWindow = useRef({ count: 0, timer: null as ReturnType<typeof setTimeout> | null });

  useDriveEvents((e: DriveEvent) => {
    if (e.type === "upsert") {
      upsertWindow.current.count += e.files.length;
      if (upsertWindow.current.timer) clearTimeout(upsertWindow.current.timer);
      upsertWindow.current.timer = setTimeout(() => {
        const n = upsertWindow.current.count;
        upsertWindow.current.count = 0;
        upsertWindow.current.timer = null;
        if (n > 0) {
          const message = n === 1 ? "1 new file added" : `${n} new files added`;
          setAnnouncement(message);
          toast(message);
        }
      }, 1500);
    } else if (e.type === "delete") {
      deleteWindow.current.count += e.ids.length;
      if (deleteWindow.current.timer) clearTimeout(deleteWindow.current.timer);
      deleteWindow.current.timer = setTimeout(() => {
        const n = deleteWindow.current.count;
        deleteWindow.current.count = 0;
        deleteWindow.current.timer = null;
        if (n > 0) {
          const message = n === 1 ? "1 file removed" : `${n} files removed`;
          setAnnouncement(message);
        }
      }, 1500);
    }
  });

  // Clear the announcement after a short delay so screen readers re-announce
  // future updates of the same text.
  useEffect(() => {
    if (!announcement) return;
    const t = setTimeout(() => setAnnouncement(""), 2000);
    return () => clearTimeout(t);
  }, [announcement]);

  return (
    <>
      {children}
      <span aria-live="polite" aria-atomic="true" className="sr-only">
        {announcement}
      </span>
    </>
  );
}

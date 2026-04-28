"use client";

import { useCallback, useEffect, useState } from "react";

/**
 * iPhone-Photos-style zoom level for the gallery grid.
 *
 * - Discrete steps so the layout looks intentional at every level.
 * - Persisted to localStorage so it survives reloads.
 * - Exposed as both a numeric "level" (index into ZOOM_LEVELS) and
 *   the corresponding pixel target row height.
 */

const STORAGE_KEY = "gdg:zoom-level";

/**
 * Each entry is the **target row height** (in CSS px) at the given zoom.
 * `pickTargetHeight()` in the layout module multiplies a viewport-derived
 * baseline by these to get the actual target.
 *
 * Level 0  = farthest out (tiny tiles, lots per row)
 * Level N  = closest in   (large tiles, few per row)
 */
export const ZOOM_LEVELS = [110, 150, 200, 260, 340, 460, 620] as const;
export const DEFAULT_ZOOM_INDEX = 3; // 260 px — feels like the iOS "Days" level

export interface ZoomState {
  /** 0..ZOOM_LEVELS.length-1 */
  level: number;
  /** Effective target row height in px. */
  targetHeight: number;
  zoomIn: () => void;
  zoomOut: () => void;
  setLevel: (n: number) => void;
  canZoomIn: boolean;
  canZoomOut: boolean;
}

function readInitialLevel(): number {
  if (typeof window === "undefined") return DEFAULT_ZOOM_INDEX;
  const raw = window.localStorage.getItem(STORAGE_KEY);
  const n = raw == null ? NaN : Number(raw);
  if (!Number.isFinite(n) || n < 0 || n >= ZOOM_LEVELS.length) return DEFAULT_ZOOM_INDEX;
  return Math.round(n);
}

export function useZoom(): ZoomState {
  const [level, setLevelState] = useState<number>(DEFAULT_ZOOM_INDEX);

  // Hydrate from localStorage after mount so SSR + first paint match.
  useEffect(() => {
    setLevelState(readInitialLevel());
  }, []);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEY, String(level));
  }, [level]);

  const setLevel = useCallback((n: number) => {
    setLevelState(Math.max(0, Math.min(ZOOM_LEVELS.length - 1, Math.round(n))));
  }, []);

  // Keyboard shortcuts: ⌘/Ctrl + / -  (the Plus key is "=" without shift).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey)) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || target?.isContentEditable) return;
      if (e.key === "+" || e.key === "=") {
        e.preventDefault();
        setLevelState((v) => Math.min(ZOOM_LEVELS.length - 1, v + 1));
      } else if (e.key === "-" || e.key === "_") {
        e.preventDefault();
        setLevelState((v) => Math.max(0, v - 1));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return {
    level,
    targetHeight: ZOOM_LEVELS[level] ?? ZOOM_LEVELS[DEFAULT_ZOOM_INDEX]!,
    zoomIn: () => setLevelState((v) => Math.min(ZOOM_LEVELS.length - 1, v + 1)),
    zoomOut: () => setLevelState((v) => Math.max(0, v - 1)),
    setLevel,
    canZoomIn: level < ZOOM_LEVELS.length - 1,
    canZoomOut: level > 0,
  };
}

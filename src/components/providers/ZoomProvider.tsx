"use client";

import { createContext, useContext, type ReactNode } from "react";

import { useZoom, type ZoomState } from "@/lib/hooks/useZoom";

const ZoomContext = createContext<ZoomState | null>(null);

/** Single source of truth for the gallery zoom level (toolbar + grid). */
export function ZoomProvider({ children }: { children: ReactNode }) {
  const value = useZoom();
  return <ZoomContext.Provider value={value}>{children}</ZoomContext.Provider>;
}

export function useZoomContext(): ZoomState {
  const ctx = useContext(ZoomContext);
  if (!ctx) throw new Error("useZoomContext must be inside <ZoomProvider>");
  return ctx;
}

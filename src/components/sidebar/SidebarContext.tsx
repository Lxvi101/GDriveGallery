"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

interface SidebarContextValue {
  open: boolean;
  setOpen: (v: boolean) => void;
  toggle: () => void;
}

const SidebarContext = createContext<SidebarContextValue | null>(null);

const STORAGE_KEY = "gdg:sidebar-open";

/**
 * Holds sidebar open/close state.
 *
 * Persisted to localStorage; collapsed by default on mobile, expanded on
 * desktop. The toolbar's toggle button and the sidebar itself both read from
 * this provider so layout shifts stay coordinated.
 */
export function SidebarStateProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState<boolean>(true);

  // Hydrate
  useEffect(() => {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored === "0") setOpen(false);
    else if (stored === "1") setOpen(true);
    else if (window.matchMedia("(max-width: 767px)").matches) setOpen(false);
  }, []);

  // Persist
  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEY, open ? "1" : "0");
  }, [open]);

  const value = useMemo<SidebarContextValue>(
    () => ({ open, setOpen, toggle: () => setOpen((v) => !v) }),
    [open],
  );

  return <SidebarContext.Provider value={value}>{children}</SidebarContext.Provider>;
}

export function useSidebar(): SidebarContextValue {
  const ctx = useContext(SidebarContext);
  if (!ctx) throw new Error("useSidebar must be inside <SidebarStateProvider>");
  return ctx;
}

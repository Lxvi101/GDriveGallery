"use client";

import type { ReactNode } from "react";

import { Sidebar } from "./Sidebar";
import { useSidebar } from "./SidebarContext";

/**
 * Shell that hosts the sidebar + the gallery main content.
 *
 * On md+ the sidebar is a flex sibling that occupies layout space; the
 * gallery resizes around it. On mobile the sidebar slides in as a drawer
 * over a backdrop (handled inside the Sidebar component itself).
 */
export function SidebarShell({ children }: { children: ReactNode }) {
  const { open, setOpen } = useSidebar();
  return (
    <div className="flex">
      <Sidebar open={open} onClose={() => setOpen(false)} />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

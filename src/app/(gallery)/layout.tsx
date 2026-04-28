import type { ReactNode } from "react";

import { Toolbar } from "@/components/grid/Toolbar";
import { SidebarShell } from "@/components/sidebar/SidebarShell";
import { SidebarStateProvider } from "@/components/sidebar/SidebarContext";

/**
 * Gallery shell: sticky toolbar + (sidebar | scrollable content).
 *
 * SidebarStateProvider wraps everything so the toolbar's toggle button and
 * the sidebar both share state. The Lightbox is rendered as a sibling of the
 * shell at `(gallery)/page.tsx` so it overlays everything when active.
 */
export default function GalleryLayout({ children }: { children: ReactNode }) {
  return (
    <SidebarStateProvider>
      <div className="min-h-dvh">
        <Toolbar />
        <SidebarShell>
          <main>{children}</main>
        </SidebarShell>
      </div>
    </SidebarStateProvider>
  );
}

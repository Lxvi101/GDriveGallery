"use client";

import { Toaster } from "sonner";
import type { ReactNode } from "react";

import { QueryProvider } from "@/components/providers/QueryProvider";
import { SSEProvider } from "@/components/providers/SSEProvider";
import { ThemeProvider } from "@/components/providers/ThemeProvider";
import { ZoomProvider } from "@/components/providers/ZoomProvider";

/**
 * Single client-component wrapper for the root layout.
 *
 * Order matters: ThemeProvider sets `data-theme` first, QueryProvider hosts
 * the cache used by SSEProvider's mutations.
 */
export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider>
      <QueryProvider>
        <SSEProvider>
          <ZoomProvider>{children}</ZoomProvider>
          <Toaster
            position="bottom-right"
            theme="dark"
            toastOptions={{
              style: {
                background: "var(--surface)",
                color: "var(--text)",
                border: "1px solid var(--border)",
              },
            }}
          />
        </SSEProvider>
      </QueryProvider>
    </ThemeProvider>
  );
}

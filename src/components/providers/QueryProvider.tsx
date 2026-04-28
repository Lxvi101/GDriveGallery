"use client";

import { QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";

import { makeQueryClient } from "@/lib/query/queryClient";

/**
 * Provides a stable QueryClient instance across React Server Component
 * hydration boundaries. We construct it via `useState(() => ...)` so the
 * client is created once per browser session, and never recreated on
 * re-render (which would invalidate every cache entry).
 */
export function QueryProvider({ children }: { children: ReactNode }) {
  const [client] = useState(() => makeQueryClient());
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

import { QueryClient } from "@tanstack/react-query";

import { ApiError } from "@/lib/api/client";

/**
 * Builds a fresh `QueryClient`. We use this both:
 *  - in `<QueryProvider>` for the singleton client used by the page, and
 *  - per-request in RSCs (`app/(gallery)/page.tsx`) to prefetch + dehydrate.
 *
 * Defaults are tuned for a media-browsing UX:
 *  - aggressive `staleTime` so navigating back doesn't refetch
 *  - light retries (the SSE channel will deliver fresher data anyway)
 *  - retries skip 4xx (no point retrying a 400/404)
 */
export function makeQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        gcTime: 5 * 60_000,
        refetchOnWindowFocus: false,
        retry: (failureCount, error) => {
          if (error instanceof ApiError && error.status >= 400 && error.status < 500) return false;
          return failureCount < 2;
        },
      },
      mutations: {
        retry: false,
      },
    },
  });
}

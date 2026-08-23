"use client";

import { useEffect } from "react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // eslint-disable-next-line no-console
    console.error("Global error boundary:", error);
  }, [error]);

  return (
    <html data-theme="dark">
      <body>
        <div className="mx-auto flex min-h-dvh max-w-lg flex-col items-center justify-center gap-3 px-6 text-center">
          <h1 className="text-lg font-semibold">Something went wrong</h1>
          <p className="text-text-muted text-sm">{error.message}</p>
          <button
            type="button"
            onClick={() => reset()}
            className="text-accent text-sm underline-offset-2 hover:underline"
          >
            Reload
          </button>
        </div>
      </body>
    </html>
  );
}

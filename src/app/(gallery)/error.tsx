"use client";

import { useEffect } from "react";

import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/grid/EmptyState";

export default function GalleryError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // eslint-disable-next-line no-console
    console.error("Gallery error boundary:", error);
  }, [error]);

  return (
    <EmptyState
      title="Something went wrong"
      description={error.message || "An unexpected error occurred while loading the gallery."}
      action={
        <Button variant="ghost" onClick={() => reset()}>
          Try again
        </Button>
      }
    />
  );
}

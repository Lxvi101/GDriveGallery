import { redirect } from "next/navigation";

import { isAuthenticated } from "@/lib/auth/oauth-client";
import { settingsRepo } from "@/lib/db/repositories/settings";
import { Gallery } from "@/components/grid/Gallery";
import { Lightbox } from "@/components/lightbox/Lightbox";

export const dynamic = "force-dynamic";

/**
 * Main gallery page (Server Component).
 *
 * Bounce to /setup if the user hasn't connected Drive yet, or if they have
 * never picked a scope (no folder set + no "all").
 *
 * The lightbox is rendered as a sibling that's always mounted but only
 * visible when `?id=<fileId>` is present. This avoids a parallel-route
 * complication while still giving us back-button-closes-overlay behavior.
 */
export default async function GalleryPage({
  searchParams,
}: {
  searchParams: Promise<{ id?: string }>;
}) {
  if (!isAuthenticated()) redirect("/setup");
  if (!settingsRepo.getScope()) redirect("/setup?step=scope");

  const { id } = await searchParams;

  return (
    <>
      <Gallery />
      <Lightbox openId={id ?? null} />
    </>
  );
}

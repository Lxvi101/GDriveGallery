import { redirect } from "next/navigation";

import { isAuthenticated } from "@/lib/auth/oauth-client";
import { workspacesRepo } from "@/lib/db/repositories/workspaces";
import { Gallery } from "@/components/grid/Gallery";
import { Lightbox } from "@/components/lightbox/Lightbox";

export const dynamic = "force-dynamic";

/**
 * Main gallery page (Server Component).
 *
 * Bounce to /setup if the user hasn't connected Drive yet, or if they have
 * never created a workspace.
 *
 * The lightbox is rendered as a sibling that's always mounted but only
 * visible when `?id=<fileId>` is present.
 */
export default async function GalleryPage({
  searchParams,
}: {
  searchParams: Promise<{ id?: string }>;
}) {
  if (!isAuthenticated()) redirect("/setup");
  if (workspacesRepo.count() === 0) redirect("/setup?step=scope");

  const { id } = await searchParams;

  return (
    <>
      <Gallery />
      <Lightbox openId={id ?? null} />
    </>
  );
}

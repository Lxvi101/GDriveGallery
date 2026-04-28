import { isAuthenticated } from "@/lib/auth/oauth-client";
import { settingsRepo } from "@/lib/db/repositories/settings";
import type { AuthStatus } from "@/lib/api/types";
import { jsonOk, withRoute } from "@/lib/api/withRoute";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/auth/status — lightweight check used by the UI shell. */
export const GET = withRoute(async () => {
  const authenticated = isAuthenticated();
  if (!authenticated) {
    return jsonOk<AuthStatus>({ authenticated: false, scopeMode: "unset" });
  }
  const scope = settingsRepo.getScope();
  const email = settingsRepo.getOwnerEmail() ?? undefined;
  return jsonOk<AuthStatus>({
    authenticated: true,
    email,
    scopeMode: scope?.mode ?? "unset",
    scopeFolderId: scope?.folderId,
    scopeFolderName: scope?.folderName,
  });
});

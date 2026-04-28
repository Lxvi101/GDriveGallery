import { isAuthenticated } from "@/lib/auth/oauth-client";
import { settingsRepo } from "@/lib/db/repositories/settings";
import { workspacesRepo } from "@/lib/db/repositories/workspaces";
import type { AuthStatus } from "@/lib/api/types";
import { jsonOk, withRoute } from "@/lib/api/withRoute";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/auth/status — lightweight check used by the UI shell. */
export const GET = withRoute(async () => {
  const authenticated = isAuthenticated();
  if (!authenticated) {
    return jsonOk<AuthStatus>({ authenticated: false, hasWorkspace: false });
  }
  return jsonOk<AuthStatus>({
    authenticated: true,
    email: settingsRepo.getOwnerEmail() ?? undefined,
    hasWorkspace: workspacesRepo.count() > 0,
  });
});

import { isAuthenticated } from "@/lib/auth/oauth-client";
import { filesRepo } from "@/lib/db/repositories/files";
import { workspacesRepo } from "@/lib/db/repositories/workspaces";
import { syncStateRepo } from "@/lib/db/repositories/sync-state";
import { isSyncInFlight } from "@/lib/sync/worker";
import { getActiveWorkspace } from "@/lib/workspaces/active";
import type { SyncStatus } from "@/lib/api/types";
import { jsonOk, withRoute } from "@/lib/api/withRoute";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = withRoute(async () => {
  const ws = getActiveWorkspace();
  const status: SyncStatus = {
    authenticated: isAuthenticated(),
    scopeConfigured: workspacesRepo.count() > 0,
    totalFiles: ws ? filesRepo.count(ws.id) : 0,
    lastFullSyncAt: syncStateRepo.getLastFullSyncAt(),
    lastIncrementalAt: syncStateRepo.getLastIncrementalAt(),
    inFlight: isSyncInFlight(),
    lastError: syncStateRepo.getLastError(),
    pageTokenSet: syncStateRepo.getPageToken() !== null,
  };
  return jsonOk(status);
});

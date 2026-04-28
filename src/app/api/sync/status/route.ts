import { isAuthenticated } from "@/lib/auth/oauth-client";
import { filesRepo } from "@/lib/db/repositories/files";
import { settingsRepo } from "@/lib/db/repositories/settings";
import { syncStateRepo } from "@/lib/db/repositories/sync-state";
import { isSyncInFlight } from "@/lib/sync/worker";
import type { SyncStatus } from "@/lib/api/types";
import { jsonOk, withRoute } from "@/lib/api/withRoute";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = withRoute(async () => {
  const status: SyncStatus = {
    authenticated: isAuthenticated(),
    scopeConfigured: settingsRepo.getScope() !== null,
    totalFiles: filesRepo.count(),
    lastFullSyncAt: syncStateRepo.getLastFullSyncAt(),
    lastIncrementalAt: syncStateRepo.getLastIncrementalAt(),
    inFlight: isSyncInFlight(),
    lastError: syncStateRepo.getLastError(),
    pageTokenSet: syncStateRepo.getPageToken() !== null,
  };
  return jsonOk(status);
});

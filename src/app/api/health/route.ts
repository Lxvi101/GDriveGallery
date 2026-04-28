import fs from "node:fs";

import { db } from "@/lib/db/sqlite";
import { paths } from "@/lib/config/paths";
import { syncStateRepo } from "@/lib/db/repositories/sync-state";
import { env } from "@/lib/config/env";
import { jsonOk, withRoute } from "@/lib/api/withRoute";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const startedAt = Date.now();

interface HealthCheck {
  ok: boolean;
  durMs: number;
  detail?: string;
}

async function check(fn: () => unknown | Promise<unknown>): Promise<HealthCheck> {
  const t0 = performance.now();
  try {
    await fn();
    return { ok: true, durMs: Math.round(performance.now() - t0) };
  } catch (err) {
    return {
      ok: false,
      durMs: Math.round(performance.now() - t0),
      detail: err instanceof Error ? err.message : String(err),
    };
  }
}

export const GET = withRoute(async () => {
  const dbCheck = await check(() => db().prepare("SELECT 1 AS ok").get());
  const cacheCheck = await check(() => fs.accessSync(paths.cacheDir, fs.constants.W_OK));
  const lastInc = syncStateRepo.getLastIncrementalAt();
  const lastIncMs = lastInc ? Date.parse(lastInc) : 0;
  const stale = lastInc != null && Date.now() - lastIncMs > env.SYNC_INTERVAL_MS * 6;

  const ok = dbCheck.ok && cacheCheck.ok && !stale;

  return jsonOk(
    {
      ok,
      uptimeMs: Date.now() - startedAt,
      now: new Date().toISOString(),
      checks: {
        db: dbCheck,
        cache: cacheCheck,
        sync: { ok: !stale, lastIncrementalAt: lastInc },
      },
    },
    { status: ok ? 200 : 503 },
  );
});

import { env } from "@/lib/config/env";
import { isAuthenticated } from "@/lib/auth/oauth-client";
import { syncStateRepo } from "@/lib/db/repositories/sync-state";
import { workspacesRepo } from "@/lib/db/repositories/workspaces";
import { logger } from "@/lib/log/logger";

import { Mutex } from "./mutex";
import { runFullSync } from "./full-sync";
import { runIncrementalSync } from "./changes";

/**
 * Background sync worker.
 *
 * Singleton. Booted once at server startup via `src/instrumentation.ts`'s
 * `register()` hook (Next.js 15 official mechanism).
 *
 * Each tick:
 *  1. Skip if no auth or no scope (user hasn't finished setup)
 *  2. Skip if already running (mutex)
 *  3. Run incremental; on success, schedule next tick
 *  4. On error, log + continue (no retry storm; next tick will try again)
 *
 * Manual triggers (`/api/sync/run`) share the same mutex so they never race.
 */

const log = () => logger().child({ component: "sync-worker" });
const mutex = new Mutex();

let started = false;
let timer: ReturnType<typeof setTimeout> | null = null;
let abort: AbortController | null = null;

export function ensureWorkerStarted(): void {
  if (started) return;
  started = true;

  abort = new AbortController();
  log().info({ intervalMs: env.SYNC_INTERVAL_MS }, "sync worker started");

  const tick = async () => {
    try {
      if (!isAuthenticated() || workspacesRepo.count() === 0) {
        // Quietly idle until setup is complete.
        return;
      }
      await mutex.run(async () => {
        await runIncrementalSync(abort?.signal);
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      log().error({ err }, "sync tick failed");
      try {
        syncStateRepo.setLastError(msg.slice(0, 500));
      } catch {
        // ignore secondary failures
      }
    } finally {
      if (started) timer = setTimeout(tick, env.SYNC_INTERVAL_MS);
    }
  };

  // Run a quick first tick to check; don't block the boot.
  void tick();

  const shutdown = () => stopWorker();
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
}

export function stopWorker(): void {
  if (!started) return;
  started = false;
  if (timer) clearTimeout(timer);
  timer = null;
  abort?.abort();
  abort = null;
  log().info("sync worker stopped");
}

/** Manual trigger entry. */
export async function triggerSync(
  mode: "full" | "incremental",
): Promise<{ upserts: number; deletes: number }> {
  if (!isAuthenticated()) throw new Error("Not authenticated");
  if (workspacesRepo.count() === 0) throw new Error("No workspaces configured");

  return mutex.run(async () => {
    const ac = new AbortController();
    if (mode === "full") {
      const out = await runFullSync(ac.signal);
      // Refresh page token & catch up any concurrent changes
      await runIncrementalSync(ac.signal);
      return out;
    }
    const inc = await runIncrementalSync(ac.signal);
    return { upserts: inc.upserts, deletes: inc.deletes };
  });
}

/** Whether the worker is currently inside a tick. */
export function isSyncInFlight(): boolean {
  return mutex.isBusy();
}

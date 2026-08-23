import { ensureWarmerStarted } from "@/lib/cache/thumb-warmer";
import { ensureWorkerStarted } from "@/lib/sync/worker";

/** Starts the background services that require the full Node.js runtime. */
export function registerNodeRuntime(): void {
  ensureWorkerStarted();
  ensureWarmerStarted();
}

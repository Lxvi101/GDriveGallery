import pLimit from "p-limit";

import { db } from "@/lib/db/sqlite";
import { UnsupportedMediaError } from "@/lib/errors";
import { logger } from "@/lib/log/logger";

import { PREVIEW_SIZE, WARM_SIZE, getThumb, type ThumbSize } from "./thumb-cache";

/**
 * Background thumbnail warmer.
 *
 * Goals
 * -----
 * - Make the first paint of any tile feel instantaneous.
 * - Without coupling to the user's request path: pre-generate `WARM_SIZE`
 *   (and a tiny `PREVIEW_SIZE`) for every indexed file in the background.
 *
 * Mechanism
 * ---------
 * - On boot, scan SQLite for files that lack a 320 px (or 64 px) thumb and
 *   queue their ids.
 * - Drain the queue with a small worker pool (`CONCURRENCY = 6`) that calls
 *   `getThumb()` directly. The disk + DB get populated as a side effect, so
 *   subsequent user requests hit the warm cache.
 * - Newly-synced files (from `runFullSync` / `runIncrementalSync`) call
 *   `enqueueWarm(ids)` so they jump to the front of the queue instead of
 *   waiting for the next scan.
 *
 * The warmer is intentionally separate from the Drive sync mutex: it makes
 * Drive CDN calls (`thumbnailLink`), not Drive REST API calls, so it has its
 * own concurrency budget.
 */

const log = () => logger().child({ component: "thumb-warmer" });

/**
 * The fast path (raw `thumbnailLink` bytes, no sharp re-encode) is purely
 * I/O-bound on Drive's CDN, which has very high per-IP capacity. A small
 * pool was leaving most of the throughput on the table; 24 saturates a
 * typical home connection without overwhelming it.
 */
const CONCURRENCY = 24;
const SIZES_TO_WARM: ThumbSize[] = [PREVIEW_SIZE, WARM_SIZE];

/** FIFO-ish queue of file IDs awaiting warming. Set keeps it deduped. */
const queue = new Set<string>();
/** IDs we've recently failed on; skip for the rest of the process lifetime. */
const failed = new Set<string>();

let started = false;
let abort: AbortController | null = null;

export function enqueueWarm(ids: Iterable<string>): void {
  for (const id of ids) {
    if (failed.has(id)) continue;
    queue.add(id);
  }
}

/** Boot the warmer. Idempotent. */
export function ensureWarmerStarted(): void {
  if (started) return;
  started = true;
  abort = new AbortController();
  log().info({ concurrency: CONCURRENCY, sizes: SIZES_TO_WARM }, "thumb warmer started");

  // Defer initial scan + loop so we don't block the boot critical path.
  setTimeout(() => void runScanAndLoop(abort!.signal), 1500);

  process.once("SIGTERM", stopWarmer);
  process.once("SIGINT", stopWarmer);
}

export function stopWarmer(): void {
  if (!started) return;
  started = false;
  abort?.abort();
  abort = null;
}

async function runScanAndLoop(signal: AbortSignal): Promise<void> {
  try {
    seedQueueFromDb();
  } catch (err) {
    log().error({ err }, "initial warm scan failed");
  }
  await loop(signal);
}

/** Find every file in the index that's missing one of our warm sizes. */
function seedQueueFromDb(): void {
  // Sort by modified_time DESC: we warm "what the user is most likely to
  // see first" before older history.
  const placeholders = SIZES_TO_WARM.map(() => "?").join(",");
  const rows = db()
    .prepare(
      `SELECT files.id
       FROM files
       WHERE files.trashed = 0
         AND (
           SELECT COUNT(DISTINCT size) FROM thumb_cache
           WHERE thumb_cache.file_id = files.id
             AND thumb_cache.size IN (${placeholders})
             AND thumb_cache.modified_time = files.modified_time
         ) < ?
       ORDER BY files.modified_time DESC
       LIMIT 100000`,
    )
    .all(...SIZES_TO_WARM, SIZES_TO_WARM.length) as Array<{ id: string }>;
  for (const r of rows) queue.add(r.id);
  log().info({ queued: rows.length }, "warmer seed complete");
}

async function loop(signal: AbortSignal): Promise<void> {
  const limit = pLimit(CONCURRENCY);
  let processedSinceTick = 0;
  let succeededSinceTick = 0;
  let unsupportedSinceTick = 0;
  let lastReportAt = Date.now();

  const reportProgressIfDue = () => {
    const now = Date.now();
    if (now - lastReportAt < 5_000) return;
    log().info(
      {
        processed: processedSinceTick,
        succeeded: succeededSinceTick,
        unsupported: unsupportedSinceTick,
        remainingQueued: queue.size,
        skippedAsFailed: failed.size,
      },
      "warmer progress",
    );
    processedSinceTick = 0;
    succeededSinceTick = 0;
    unsupportedSinceTick = 0;
    lastReportAt = now;
  };

  while (!signal.aborted) {
    if (queue.size === 0) {
      // Drain progress one last time before going idle.
      reportProgressIfDue();
      await sleep(60_000, signal);
      if (queue.size === 0) {
        try {
          seedQueueFromDb();
        } catch {
          /* swallow */
        }
      }
      continue;
    }

    // Snapshot a batch and clear them from the queue immediately so a
    // concurrent enqueueWarm call doesn't dispatch them again.
    const batch = Array.from(queue).slice(0, 50);
    for (const id of batch) queue.delete(id);

    await Promise.allSettled(
      batch.flatMap((id) =>
        SIZES_TO_WARM.map((size) =>
          limit(async () => {
            if (signal.aborted) return;
            processedSinceTick++;
            try {
              await getThumb(id, size);
              succeededSinceTick++;
            } catch (err) {
              // 415 means "we know this file can't have a thumb" — skip it
              // permanently for the rest of this process. Anything else is
              // worth one retry on the next pass (network blip, rate limit).
              if (err instanceof UnsupportedMediaError) {
                unsupportedSinceTick++;
                failed.add(id);
                return;
              }
              log().debug(
                { fileId: id, size, err: (err as Error).message },
                "warm failed",
              );
              if (failed.has(id)) return;
              failed.add(id);
            }
          }),
        ),
      ),
    );

    reportProgressIfDue();
  }
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const t = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(t);
      resolve();
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

/** Test/debug helper. */
export function _warmerStatsForTests() {
  return { queued: queue.size, failed: failed.size, started };
}

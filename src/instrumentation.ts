/**
 * Next.js 15 instrumentation hook.
 *
 * Runs once per server-runtime boot. We use it to start two background loops:
 *
 *   - Drive-sync worker: pulls metadata changes from the Drive Changes API
 *     into the local SQLite index.
 *   - Thumb warmer: pre-generates 64 px + 320 px thumbnails for every file
 *     in the index so the gallery's first paint is instant.
 *
 * The check on `NEXT_RUNTIME === 'nodejs'` skips initialization when this
 * file is loaded in the Edge runtime (where our native deps would not be
 * available).
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  // Lazy-import server-only modules so the Edge bundle doesn't try to
  // resolve `better-sqlite3` / `sharp`.
  const [{ ensureWorkerStarted }, { ensureWarmerStarted }] = await Promise.all([
    import("@/lib/sync/worker"),
    import("@/lib/cache/thumb-warmer"),
  ]);

  ensureWorkerStarted();
  ensureWarmerStarted();
}

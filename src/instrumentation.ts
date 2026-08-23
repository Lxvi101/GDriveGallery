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
  if (process.env.NEXT_RUNTIME === "nodejs") {
    // Keep the entire Node-only import graph behind one runtime-specific module
    // so Proxy's Edge bundle never traverses native or Node.js dependencies.
    const { registerNodeRuntime } = await import("./instrumentation.node");
    registerNodeRuntime();
  }
}

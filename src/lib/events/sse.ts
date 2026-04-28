import { eventBus, type BufferedEvent } from "./bus";

/**
 * Build an SSE `ReadableStream` for a Next.js Route Handler.
 *
 * - Replays any events newer than `lastEventId` (best-effort; ring buffer).
 * - Sends a heartbeat comment every 25s to defeat proxy idle timeouts.
 * - Cleans up subscription + heartbeat on `req.signal.aborted`.
 */
export function buildSseStream(req: Request): Response {
  const url = new URL(req.url);
  const lastEventIdHeader = req.headers.get("last-event-id");
  const lastEventIdParam = url.searchParams.get("lastEventId");
  const lastEventId = lastEventIdHeader ?? lastEventIdParam;

  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      const safeEnqueue = (chunk: Uint8Array) => {
        if (closed) return;
        try {
          controller.enqueue(chunk);
        } catch {
          /* enqueue after close — ignore */
        }
      };

      const writeEvent = (e: BufferedEvent) => {
        const lines = [
          `id: ${e.id}`,
          `event: ${e.event.type}`,
          `data: ${JSON.stringify(e.event)}`,
          "",
          "",
        ];
        safeEnqueue(encoder.encode(lines.join("\n")));
      };

      // Initial comment + retry hint
      safeEnqueue(encoder.encode(`retry: 2000\n: connected at ${new Date().toISOString()}\n\n`));

      // Replay any missed events
      const missed = eventBus.replaySince(lastEventId);
      for (const m of missed) writeEvent(m);

      const unsubscribe = eventBus.subscribe(writeEvent);

      const heartbeat = setInterval(() => {
        safeEnqueue(encoder.encode(`: ping ${Date.now()}\n\n`));
      }, 25_000);

      const cleanup = () => {
        if (closed) return;
        closed = true;
        clearInterval(heartbeat);
        unsubscribe();
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      };

      req.signal.addEventListener("abort", cleanup, { once: true });
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}

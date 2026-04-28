import { buildSseStream } from "@/lib/events/sse";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/events — Server-Sent Events stream of Drive change diffs. */
export function GET(req: Request): Response {
  return buildSseStream(req);
}

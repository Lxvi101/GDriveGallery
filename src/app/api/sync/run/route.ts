import { z } from "zod";

import { triggerSync } from "@/lib/sync/worker";
import { jsonOk, withRoute } from "@/lib/api/withRoute";
import { BadRequestError } from "@/lib/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BodySchema = z.object({ mode: z.enum(["full", "incremental"]).default("incremental") });

/** POST /api/sync/run — manually kick a sync. Shares the worker mutex. */
export const POST = withRoute(async (req) => {
  let body: unknown = {};
  try {
    body = await req.json();
  } catch {
    /* empty body is fine */
  }
  const parsed = BodySchema.safeParse(body);
  if (!parsed.success) throw new BadRequestError("Invalid body", { issues: parsed.error.issues });
  const out = await triggerSync(parsed.data.mode);
  return jsonOk({ ok: true, ...out });
});

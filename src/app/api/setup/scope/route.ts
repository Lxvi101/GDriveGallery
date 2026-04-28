import { z } from "zod";

import { getFolderName } from "@/lib/drive/folders";
import { settingsRepo } from "@/lib/db/repositories/settings";
import { triggerSync } from "@/lib/sync/worker";
import { jsonOk, withRoute } from "@/lib/api/withRoute";
import { BadRequestError } from "@/lib/errors";
import { logger } from "@/lib/log/logger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BodySchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("all") }),
  z.object({ mode: z.literal("folder"), folderId: z.string().min(1) }),
]);

/**
 * POST /api/setup/scope
 *
 * Persist the user's chosen sync scope, then kick off a full sync. The full
 * sync runs through the worker mutex so concurrent ticks won't collide.
 */
export const POST = withRoute(async (req) => {
  let body: unknown = null;
  try {
    body = await req.json();
  } catch {
    throw new BadRequestError("Body must be JSON");
  }
  const parsed = BodySchema.safeParse(body);
  if (!parsed.success) {
    throw new BadRequestError("Invalid scope body", { issues: parsed.error.issues });
  }

  if (parsed.data.mode === "all") {
    settingsRepo.setScope({ mode: "all" });
  } else {
    const folderName = (await getFolderName(parsed.data.folderId)) ?? parsed.data.folderId;
    settingsRepo.setScope({
      mode: "folder",
      folderId: parsed.data.folderId,
      folderName,
    });
  }

  // Fire-and-forget: don't block the response on a potentially long full sync.
  void triggerSync("full").catch((err) =>
    logger().child({ component: "setup-scope" }).error({ err }, "initial full sync failed"),
  );

  return jsonOk({ ok: true, scope: settingsRepo.getScope() });
});

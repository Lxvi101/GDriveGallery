import { listChildFolders } from "@/lib/drive/folders";
import type { DriveFolderDTO } from "@/lib/api/types";
import { jsonOk, withRoute } from "@/lib/api/withRoute";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/drive/folders?parent=<id>
 *
 * Returns the immediate child folders of `parent` (default: 'root').
 * Used by the setup wizard's folder picker.
 */
export const GET = withRoute(async (req) => {
  const url = new URL(req.url);
  const parent = url.searchParams.get("parent") ?? "root";
  const folders = await listChildFolders(parent);
  const dto: DriveFolderDTO[] = folders;
  return jsonOk({ parent, folders: dto });
});

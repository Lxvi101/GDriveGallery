import { google, type drive_v3 } from "googleapis";
import pLimit from "p-limit";

import { requireAuthenticatedClient } from "@/lib/auth/oauth-client";

/**
 * Drive API access layer.
 *
 * - One concurrency limiter for ALL Drive calls. Without this, the sync worker
 *   plus thumbnail fetches plus media proxies can saturate the user's
 *   per-100-second quota.
 * - The client itself is built per-call from `requireAuthenticatedClient()` so
 *   token rotation is always honored.
 */

const driveLimit = pLimit(8);

export async function drive(): Promise<drive_v3.Drive> {
  const auth = await requireAuthenticatedClient();
  return google.drive({ version: "v3", auth });
}

/** Run a Drive call through the global concurrency limiter. */
export function driveRun<T>(fn: () => Promise<T>): Promise<T> {
  return driveLimit(fn);
}

export type Drive = drive_v3.Drive;
export type DriveFile = drive_v3.Schema$File;
export type DriveChange = drive_v3.Schema$Change;

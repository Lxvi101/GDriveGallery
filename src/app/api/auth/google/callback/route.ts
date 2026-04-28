import { NextResponse } from "next/server";
import { google } from "googleapis";

import { credentialStore } from "@/lib/auth/credential-store";
import { oauthClient, resetOauthClient } from "@/lib/auth/oauth-client";
import { settingsRepo } from "@/lib/db/repositories/settings";
import { withRoute } from "@/lib/api/withRoute";
import { BadRequestError } from "@/lib/errors";
import { logger } from "@/lib/log/logger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/auth/google/callback
 *
 * Exchanges the authorization code for tokens, persists them encrypted, and
 * fetches the user's email so the toolbar can show "Signed in as ...".
 *
 * Redirects to /setup?step=scope on success, /setup?error=... on failure.
 */
export const GET = withRoute(async (req) => {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const errorParam = url.searchParams.get("error");
  const cookieState = req.cookies.get("oauth_state")?.value;

  if (errorParam) throw new BadRequestError(`OAuth error: ${errorParam}`);
  if (!code) throw new BadRequestError("Missing authorization code");
  if (!state || !cookieState || state !== cookieState) {
    throw new BadRequestError("Invalid OAuth state");
  }

  const client = oauthClient();
  const { tokens } = await client.getToken(code);

  if (!tokens.refresh_token) {
    // Should not happen because we always pass `prompt=consent`, but guard anyway.
    throw new BadRequestError(
      "Google did not return a refresh token. Revoke this app at https://myaccount.google.com/permissions and retry.",
    );
  }

  credentialStore.save({
    refresh_token: tokens.refresh_token,
    access_token: tokens.access_token ?? undefined,
    expiry_date: tokens.expiry_date ?? undefined,
    scope: tokens.scope ?? undefined,
    token_type: tokens.token_type ?? undefined,
    id_token: tokens.id_token ?? undefined,
  });
  resetOauthClient();

  // Best-effort: capture the user's email for display purposes.
  try {
    const auth = oauthClient();
    auth.setCredentials(tokens);
    const oauth2 = google.oauth2({ version: "v2", auth });
    const me = await oauth2.userinfo.get();
    if (me.data.email) settingsRepo.setOwnerEmail(me.data.email);
  } catch (err) {
    logger().child({ component: "auth-callback" }).warn({ err }, "could not fetch user email");
  }

  const next = new URL("/setup?step=scope", req.url);
  const response = NextResponse.redirect(next);
  response.cookies.delete("oauth_state");
  return response;
});

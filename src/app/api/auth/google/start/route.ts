import { NextResponse } from "next/server";
import { nanoid } from "nanoid";

import { buildAuthUrl } from "@/lib/auth/oauth-client";
import { withRoute } from "@/lib/api/withRoute";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/auth/google/start
 *
 * Generates an OAuth state nonce, stashes it in an HttpOnly cookie, and
 * 302-redirects the user to Google's consent screen.
 */
export const GET = withRoute(async (req) => {
  const state = nanoid(24);
  const url = buildAuthUrl(state);
  const response = NextResponse.redirect(url);
  response.cookies.set("oauth_state", state, {
    httpOnly: true,
    sameSite: "lax",
    secure: req.nextUrl.protocol === "https:",
    path: "/",
    maxAge: 600, // 10 minutes
  });
  return response;
});

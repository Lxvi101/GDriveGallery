import { google } from "googleapis";
import type { OAuth2Client } from "google-auth-library";

import { derived, env } from "@/lib/config/env";
import { logger } from "@/lib/log/logger";
import { AuthExpiredError, AuthRequiredError } from "@/lib/errors";

import { credentialStore } from "./credential-store";

/**
 * Singleton OAuth2 client.
 *
 * - Lazily constructed on first use.
 * - Loads the persisted refresh token if present.
 * - Listens for the `tokens` event to write back rotated access tokens.
 * - On `invalid_grant` during a request, the credential file is wiped so the
 *   UI naturally redirects to /setup the next time a request is made.
 */

export const SCOPES = [
  "https://www.googleapis.com/auth/drive.readonly",
  // Lets us greet the user by email in the toolbar / setup wizard
  "https://www.googleapis.com/auth/userinfo.email",
] as const;

const log = () => logger().child({ component: "oauth-client" });

let cached: OAuth2Client | null = null;

function build(): OAuth2Client {
  const client = new google.auth.OAuth2({
    clientId: env.GOOGLE_CLIENT_ID,
    clientSecret: env.GOOGLE_CLIENT_SECRET,
    redirectUri: derived.oauthRedirectUri,
  });

  // Persist any token rotations Google hands us.
  client.on("tokens", (tokens) => {
    try {
      credentialStore.patch({
        refresh_token: tokens.refresh_token ?? undefined,
        access_token: tokens.access_token ?? undefined,
        expiry_date: tokens.expiry_date ?? undefined,
        scope: tokens.scope ?? undefined,
        token_type: tokens.token_type ?? undefined,
        id_token: tokens.id_token ?? undefined,
      });
    } catch (err) {
      log().error({ err }, "failed to persist rotated tokens");
    }
  });

  // Hydrate from disk if we have a refresh token.
  const persisted = credentialStore.load();
  if (persisted) {
    client.setCredentials({
      refresh_token: persisted.refresh_token,
      access_token: persisted.access_token,
      expiry_date: persisted.expiry_date,
      scope: persisted.scope,
      token_type: persisted.token_type,
    });
  }

  return client;
}

export function oauthClient(): OAuth2Client {
  if (!cached) cached = build();
  return cached;
}

/** True iff a refresh token is available on disk. */
export function isAuthenticated(): boolean {
  return credentialStore.exists();
}

/**
 * Throws AuthRequired if not configured at all, or AuthExpired if the
 * persisted refresh token has been rejected.
 */
export async function requireAuthenticatedClient(): Promise<OAuth2Client> {
  const client = oauthClient();
  if (!isAuthenticated()) throw new AuthRequiredError();
  try {
    // Triggers a refresh if the access token is expired/missing
    await client.getAccessToken();
    return client;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (message.includes("invalid_grant")) {
      log().warn("refresh token rejected; clearing credentials");
      credentialStore.clear();
      throw new AuthExpiredError();
    }
    throw err;
  }
}

/** Force-rebuild the client (e.g. after re-authentication or credential clear). */
export function resetOauthClient(): void {
  cached = null;
}

export function buildAuthUrl(state: string): string {
  return oauthClient().generateAuthUrl({
    access_type: "offline",
    prompt: "consent", // ensures refresh_token is returned every time
    scope: SCOPES.slice(),
    include_granted_scopes: true,
    state,
  });
}

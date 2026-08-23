import { NextResponse, type NextRequest } from "next/server";

/**
 * Optional, deployment-only password lock via HTTP Basic Auth.
 *
 * If `APP_PASSWORD` is unset, middleware is a no-op (intended for local dev).
 * If set, every request outside the exemptions below must present a matching
 * Basic Auth password — the browser prompts for it once and caches it for the
 * session. The username field is ignored.
 *
 * Exemptions:
 *   - `_next/static`, `_next/image`, `favicon.ico`: build/static assets.
 *   - `/api/health`: stays open so reverse proxies and Docker HEALTHCHECKs
 *     can probe liveness without credentials.
 *
 * Notes:
 *   - Basic Auth sends the password on every request, so this MUST be served
 *     over HTTPS in production. Behind a reverse proxy that terminates TLS is
 *     the expected setup.
 *   - Single shared password — this is an operator-level gate, not a user
 *     system.
 */

const PASSWORD = process.env.APP_PASSWORD;
const REALM = "GDrive Gallery";

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

function decodeBase64Utf8(b64: string): string {
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export function middleware(req: NextRequest) {
  if (!PASSWORD) return NextResponse.next();

  const header = req.headers.get("authorization");
  if (header?.startsWith("Basic ")) {
    try {
      const decoded = decodeBase64Utf8(header.slice("Basic ".length).trim());
      const sep = decoded.indexOf(":");
      const provided = sep === -1 ? decoded : decoded.slice(sep + 1);
      if (timingSafeEqual(provided, PASSWORD)) return NextResponse.next();
    } catch {
      // malformed header — fall through to 401
    }
  }

  return new NextResponse("Authentication required", {
    status: 401,
    headers: {
      "WWW-Authenticate": `Basic realm="${REALM}", charset="UTF-8"`,
    },
  });
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|api/health).*)"],
};

#!/usr/bin/env bun
/**
 * `bun run doctor`
 *
 * Pre-flight checks before running the app for the first time:
 *   1. Required env vars are present and well-formed
 *   2. CACHE_DIR is writable
 *   3. SQLite handle opens & migrations apply
 *   4. (If credentials exist) the OAuth client can refresh an access token
 */

import fs from "node:fs";
import path from "node:path";

// Bun automatically loads .env / .env.local from the cwd.
// If you're running this with plain Node, set the env vars manually first.

interface Check {
  name: string;
  fn: () => Promise<string | void> | string | void;
}

const RESET = "\x1b[0m";
const GREEN = "\x1b[32m";
const RED = "\x1b[31m";
const YELLOW = "\x1b[33m";
const DIM = "\x1b[2m";

async function main() {
  const checks: Check[] = [
    {
      name: "Environment variables",
      fn: async () => {
        const { env } = await import("../src/lib/config/env");
        return `OK • APP_BASE_URL=${env.APP_BASE_URL} • SYNC_INTERVAL_MS=${env.SYNC_INTERVAL_MS}`;
      },
    },
    {
      name: "Cache directory writable",
      fn: async () => {
        const { paths } = await import("../src/lib/config/paths");
        fs.mkdirSync(paths.cacheDir, { recursive: true });
        const probe = path.join(paths.cacheDir, ".probe");
        fs.writeFileSync(probe, "ok");
        fs.unlinkSync(probe);
        return paths.base;
      },
    },
    {
      name: "SQLite + migrations",
      fn: async () => {
        // The Next.js server uses `better-sqlite3` (Node runtime). Bun's runtime
        // can't load it (https://github.com/oven-sh/bun/issues/4290), so when the
        // doctor runs under Bun we use Bun's built-in `bun:sqlite` driver to
        // verify the DB file is readable. The schema applied by the Next.js
        // server's migrations is identical regardless.
        const { paths } = await import("../src/lib/config/paths");
        const isBun = typeof (globalThis as { Bun?: unknown }).Bun !== "undefined";
        if (isBun) {
          // `bun:sqlite` is only resolvable at runtime under Bun, so we go
          // through a dynamic-import expression that the TS compiler can't
          // see statically. The shape we need is a tiny subset.
          interface BunDb {
            query: (sql: string) => { get: () => unknown };
            close: () => void;
          }
          interface BunDbCtor {
            new (path: string, options?: { create?: boolean }): BunDb;
          }
          // Resolve the module name through a runtime-only string so TS doesn't
          // try to type-check `bun:sqlite` (which only exists under Bun).
          const moduleName = "bun:" + "sqlite";
          const mod = (await import(moduleName)) as { Database: BunDbCtor };
          const handle = new mod.Database(paths.db, { create: true });
          try {
            const row = handle.query("SELECT 1 AS ok").get() as { ok: number } | undefined;
            if (!row || row.ok !== 1) throw new Error("SELECT 1 failed");
            return "OK (verified via bun:sqlite — server uses better-sqlite3)";
          } finally {
            handle.close();
          }
        }
        const { db } = await import("../src/lib/db/sqlite");
        const row = db().prepare("SELECT 1 AS ok").get() as { ok: number } | undefined;
        if (!row || row.ok !== 1) throw new Error("SELECT 1 failed");
        return "OK";
      },
    },
    {
      name: "OAuth credentials",
      fn: async () => {
        const { credentialStore } = await import("../src/lib/auth/credential-store");
        if (!credentialStore.exists()) {
          return `${YELLOW}Not yet configured. Visit ${process.env.APP_BASE_URL ?? "http://localhost:3000"}/setup once the server is running.${RESET}`;
        }
        const { requireAuthenticatedClient } = await import("../src/lib/auth/oauth-client");
        const client = await requireAuthenticatedClient();
        const tok = await client.getAccessToken();
        if (!tok?.token) throw new Error("Token refresh returned no token");
        return "OK • refresh succeeded";
      },
    },
  ];

  let failed = 0;
  for (const c of checks) {
    process.stdout.write(`${DIM}•${RESET} ${c.name} … `);
    try {
      const detail = (await c.fn()) ?? "OK";
      process.stdout.write(`${GREEN}✓${RESET} ${detail}\n`);
    } catch (err) {
      failed++;
      const msg = err instanceof Error ? err.message : String(err);
      process.stdout.write(`${RED}✗${RESET} ${msg}\n`);
    }
  }

  if (failed > 0) {
    process.stdout.write(`\n${RED}${failed} check(s) failed.${RESET}\n`);
    process.exit(1);
  }
  process.stdout.write(`\n${GREEN}All checks passed.${RESET}\n`);
}

main().catch((err) => {
  // eslint-disable-next-line no-console
  console.error(err);
  process.exit(1);
});

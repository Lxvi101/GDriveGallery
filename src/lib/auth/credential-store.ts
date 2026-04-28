import fs from "node:fs";
import path from "node:path";

import { paths } from "@/lib/config/paths";
import { logger } from "@/lib/log/logger";

import { decrypt, encrypt } from "./crypto";

/**
 * Persisted Google OAuth credentials.
 *
 * Stored encrypted (AES-256-GCM) at `paths.credentials`.
 * `refresh_token` is the only field strictly required to bootstrap; the rest
 * are written back from `googleapis` token-refresh events for convenience.
 */
export interface PersistedCredentials {
  refresh_token: string;
  access_token?: string;
  expiry_date?: number;
  scope?: string;
  token_type?: string;
  id_token?: string;
}

const log = () => logger().child({ component: "credential-store" });

export const credentialStore = {
  exists(): boolean {
    return fs.existsSync(paths.credentials);
  },

  load(): PersistedCredentials | null {
    if (!this.exists()) return null;
    try {
      const blob = fs.readFileSync(paths.credentials, "utf8");
      const json = decrypt(blob);
      const parsed = JSON.parse(json) as PersistedCredentials;
      if (!parsed.refresh_token) return null;
      return parsed;
    } catch (err) {
      log().error({ err }, "failed to load credentials; treating as missing");
      return null;
    }
  },

  save(creds: PersistedCredentials): void {
    if (!creds.refresh_token) {
      throw new Error("Refusing to persist credentials without refresh_token");
    }
    fs.mkdirSync(path.dirname(paths.credentials), { recursive: true });
    const blob = encrypt(JSON.stringify(creds));
    fs.writeFileSync(paths.credentials, blob, { mode: 0o600 });
  },

  /**
   * Merge-patch existing credentials. Used by the OAuth2 client `tokens` event
   * to record rotated access tokens / expiry dates without losing the
   * refresh_token (Google sometimes omits it in subsequent responses).
   */
  patch(partial: Partial<PersistedCredentials>): void {
    const existing = this.load();
    if (!existing) {
      // No existing file → require a refresh_token in the patch
      if (!partial.refresh_token) return;
      this.save(partial as PersistedCredentials);
      return;
    }
    const next: PersistedCredentials = { ...existing, ...partial };
    if (!next.refresh_token) next.refresh_token = existing.refresh_token;
    this.save(next);
  },

  clear(): void {
    if (this.exists()) {
      fs.unlinkSync(paths.credentials);
      log().warn("credentials cleared");
    }
  },
};

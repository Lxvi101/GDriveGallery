import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import { env } from "@/lib/config/env";
import { paths } from "@/lib/config/paths";

/**
 * Encryption helpers for the persisted Google refresh-token blob.
 *
 * The encryption key is derived from `GOOGLE_CLIENT_SECRET` plus a per-install
 * random salt persisted (file-mode 0600) alongside the credentials. This means:
 *  - rotating the OAuth client secret invalidates the persisted token (good)
 *  - copying the file to another machine without the salt won't decrypt
 *  - we never need a separate `ENCRYPTION_KEY` env var
 *
 * Format on disk: `v1.<base64url(iv)>.<base64url(authTag)>.<base64url(ciphertext)>`
 */

const ALG = "aes-256-gcm";
const IV_BYTES = 12;
const TAG_BYTES = 16;
const KEY_BYTES = 32;

function loadOrCreateSalt(): Buffer {
  fs.mkdirSync(path.dirname(paths.credentialsSalt), { recursive: true });
  if (fs.existsSync(paths.credentialsSalt)) {
    return fs.readFileSync(paths.credentialsSalt);
  }
  const salt = crypto.randomBytes(32);
  fs.writeFileSync(paths.credentialsSalt, salt, { mode: 0o600 });
  return salt;
}

let cachedKey: Buffer | null = null;

function key(): Buffer {
  if (cachedKey) return cachedKey;
  const salt = loadOrCreateSalt();
  cachedKey = crypto.scryptSync(env.GOOGLE_CLIENT_SECRET, salt, KEY_BYTES);
  return cachedKey;
}

export function encrypt(plaintext: string): string {
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv(ALG, key(), iv);
  const enc = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1.${iv.toString("base64url")}.${tag.toString("base64url")}.${enc.toString("base64url")}`;
}

export function decrypt(token: string): string {
  const parts = token.split(".");
  if (parts.length !== 4 || parts[0] !== "v1") {
    throw new Error("Invalid encrypted token format");
  }
  const iv = Buffer.from(parts[1]!, "base64url");
  const tag = Buffer.from(parts[2]!, "base64url");
  const enc = Buffer.from(parts[3]!, "base64url");
  if (iv.length !== IV_BYTES || tag.length !== TAG_BYTES) {
    throw new Error("Invalid encrypted token framing");
  }
  const decipher = crypto.createDecipheriv(ALG, key(), iv);
  decipher.setAuthTag(tag);
  const plain = Buffer.concat([decipher.update(enc), decipher.final()]);
  return plain.toString("utf8");
}

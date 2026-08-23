import { GaxiosError } from "gaxios";

import { logger } from "@/lib/log/logger";
import { resetOauthClient } from "@/lib/auth/oauth-client";
import { AuthExpiredError, DriveApiError, RateLimitError } from "@/lib/errors";

const log = () => logger().child({ component: "drive-retry" });

/**
 * Retry policy for Drive API calls.
 *
 *  - 429 / 5xx / quota errors → exponential backoff with jitter
 *  - 401 → force OAuth client rebuild, retry once
 *  - 403 with reason `rateLimitExceeded`/`userRateLimitExceeded` → backoff
 *  - Other 4xx → throw immediately as DriveApiError
 *
 * Caller can pass an AbortSignal to cancel between attempts.
 */
export interface RetryOptions {
  attempts?: number;
  baseMs?: number;
  capMs?: number;
  signal?: AbortSignal;
  /** Logical operation name for log lines. */
  op?: string;
}

const DEFAULTS: Required<Omit<RetryOptions, "signal">> = {
  attempts: 6,
  baseMs: 250,
  capMs: 32_000,
  op: "drive-call",
};

function jitter(ms: number): number {
  return ms / 2 + Math.random() * (ms / 2);
}

interface ClassifiedError {
  retryable: boolean;
  forceTokenRefresh: boolean;
  publicMessage: string;
  status?: number;
  reason?: string;
}

function classify(err: unknown): ClassifiedError {
  if (err instanceof GaxiosError) {
    const status = err.response?.status ?? 0;
    const data = err.response?.data as
      | { error?: { errors?: Array<{ reason?: string }>; message?: string } }
      | undefined;
    const reason = data?.error?.errors?.[0]?.reason;
    const message = data?.error?.message ?? err.message;

    if (status === 401)
      return { retryable: true, forceTokenRefresh: true, publicMessage: message, status, reason };
    if (status === 429)
      return { retryable: true, forceTokenRefresh: false, publicMessage: message, status, reason };
    if (status === 403 && (reason === "rateLimitExceeded" || reason === "userRateLimitExceeded")) {
      return { retryable: true, forceTokenRefresh: false, publicMessage: message, status, reason };
    }
    if (status >= 500 && status < 600) {
      return { retryable: true, forceTokenRefresh: false, publicMessage: message, status, reason };
    }
    return { retryable: false, forceTokenRefresh: false, publicMessage: message, status, reason };
  }
  // Network / abort errors
  const msg = err instanceof Error ? err.message : String(err);
  const retryable =
    msg.includes("ECONNRESET") ||
    msg.includes("ETIMEDOUT") ||
    msg.includes("EAI_AGAIN") ||
    msg.includes("network");
  return { retryable, forceTokenRefresh: false, publicMessage: msg };
}

export async function withRetry<T>(fn: () => Promise<T>, opts: RetryOptions = {}): Promise<T> {
  const cfg = { ...DEFAULTS, ...opts };
  let attempt = 0;

  while (true) {
    if (cfg.signal?.aborted) throw new DOMException("Aborted", "AbortError");
    try {
      return await fn();
    } catch (err) {
      const c = classify(err);

      if (c.forceTokenRefresh && attempt === 0) {
        log().warn({ op: cfg.op }, "auth error from drive; rebuilding client");
        resetOauthClient();
        attempt++;
        continue;
      }

      if (!c.retryable || attempt >= cfg.attempts - 1) {
        if (c.status === 401) throw new AuthExpiredError();
        if (
          c.status === 429 ||
          c.reason === "rateLimitExceeded" ||
          c.reason === "userRateLimitExceeded"
        ) {
          throw new RateLimitError(c.publicMessage);
        }
        throw new DriveApiError(c.publicMessage, {
          status: c.status,
          reason: c.reason,
          cause: err,
        });
      }

      const delay = Math.min(cfg.baseMs * 2 ** attempt, cfg.capMs);
      const ms = jitter(delay);
      log().warn(
        { op: cfg.op, attempt, status: c.status, reason: c.reason, delayMs: Math.round(ms) },
        "drive call failed; retrying",
      );
      await sleep(ms, cfg.signal);
      attempt++;
    }
  }
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(t);
      reject(new DOMException("Aborted", "AbortError"));
    };
    if (signal) signal.addEventListener("abort", onAbort, { once: true });
  });
}

import { NextResponse } from "next/server";

/**
 * Typed error hierarchy.
 *
 * Every error thrown inside our API/route layer should be a subclass of
 * `AppError`. The `withRoute()` wrapper catches any non-AppError and converts
 * it to an `InternalError` so we never leak raw stack traces to the client.
 */

export type ErrorCode =
  | "AUTH_REQUIRED"
  | "AUTH_EXPIRED"
  | "DRIVE_API_ERROR"
  | "RATE_LIMITED"
  | "NOT_FOUND"
  | "BAD_REQUEST"
  | "CACHE_ERROR"
  | "CONFIG_ERROR"
  | "INTERNAL";

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly meta: Readonly<Record<string, unknown>>;
  /**
   * If true, the route wrapper logs at `debug` level without a stack trace.
   * Use for *expected* error states where a stack would be noise — e.g.
   * 404s for known-missing files, 415s for files Drive can't thumbnail.
   */
  readonly silent: boolean;

  constructor(
    code: ErrorCode,
    message: string,
    options: {
      status?: number;
      cause?: unknown;
      meta?: Record<string, unknown>;
      silent?: boolean;
    } = {},
  ) {
    super(message, options.cause ? { cause: options.cause } : undefined);
    this.name = this.constructor.name;
    this.code = code;
    this.status = options.status ?? 500;
    this.meta = Object.freeze({ ...(options.meta ?? {}) });
    this.silent = options.silent ?? false;
    if (Error.captureStackTrace) Error.captureStackTrace(this, this.constructor);
  }

  toResponse(reqId?: string): NextResponse {
    return NextResponse.json(
      {
        error: { code: this.code, message: this.message, ...(reqId ? { reqId } : {}) },
      },
      { status: this.status },
    );
  }
}

export class AuthRequiredError extends AppError {
  constructor(message = "Authentication required") {
    super("AUTH_REQUIRED", message, { status: 401 });
  }
}

export class AuthExpiredError extends AppError {
  constructor(message = "Authentication expired; please re-authorize") {
    super("AUTH_EXPIRED", message, { status: 401 });
  }
}

export class DriveApiError extends AppError {
  constructor(
    message: string,
    options: { status?: number; reason?: string; cause?: unknown } = {},
  ) {
    super("DRIVE_API_ERROR", message, {
      status: options.status ?? 502,
      cause: options.cause,
      meta: { reason: options.reason },
    });
  }
}

export class RateLimitError extends AppError {
  constructor(message = "Drive API rate limit exceeded") {
    super("RATE_LIMITED", message, { status: 429 });
  }
}

export class NotFoundError extends AppError {
  constructor(message = "Not found") {
    super("NOT_FOUND", message, { status: 404 });
  }
}

export class BadRequestError extends AppError {
  constructor(message: string, meta?: Record<string, unknown>) {
    super("BAD_REQUEST", message, { status: 400, meta });
  }
}

export class CacheError extends AppError {
  constructor(message: string, cause?: unknown) {
    super("CACHE_ERROR", message, { status: 500, cause });
  }
}

/**
 * The source media exists but we can't generate a thumbnail from it (e.g.
 * a video for which Drive didn't surface a thumbnailLink, or an exotic
 * raw-format file). Distinct from CacheError so the route can return 415
 * and clients can render a graceful "no preview" placeholder.
 *
 * Marked `silent: true` because this is an expected condition for many
 * legitimate Drive items, not a bug — full stack traces in the log just
 * make real errors harder to find.
 */
export class UnsupportedMediaError extends AppError {
  constructor(message = "Cannot generate a thumbnail for this file") {
    super("CACHE_ERROR", message, { status: 415, silent: true });
  }
}

export class ConfigError extends AppError {
  constructor(message: string) {
    super("CONFIG_ERROR", message, { status: 500 });
  }
}

export class InternalError extends AppError {
  constructor(message = "Internal server error", cause?: unknown) {
    super("INTERNAL", message, { status: 500, cause });
  }
}

/** Coerce any thrown value to an AppError. */
export function toAppError(err: unknown): AppError {
  if (err instanceof AppError) return err;
  if (err instanceof Error) return new InternalError(err.message, err);
  return new InternalError(typeof err === "string" ? err : "Unknown error", err);
}

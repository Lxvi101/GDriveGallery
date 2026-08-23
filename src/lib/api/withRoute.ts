import { NextResponse, type NextRequest } from "next/server";
import { nanoid } from "nanoid";

import { AppError, toAppError } from "@/lib/errors";
import { logger } from "@/lib/log/logger";

type RouteContext<P extends Record<string, string | string[]> = Record<string, never>> = {
  params: Promise<P>;
};

type RouteHandler<P extends Record<string, string | string[]>> = (
  req: NextRequest,
  ctx: RouteContext<P> & { reqId: string },
) => Promise<Response> | Response;

/**
 * Standard wrapper for every API Route Handler.
 *
 * Responsibilities:
 *  - assigns a request id and propagates it on `x-request-id` (in/out)
 *  - logs request line + duration on success
 *  - catches anything thrown, normalizes to AppError, logs, returns JSON
 */
export function withRoute<P extends Record<string, string | string[]> = Record<string, never>>(
  handler: RouteHandler<P>,
) {
  return async (req: NextRequest, ctx: RouteContext<P>): Promise<Response> => {
    const reqId = req.headers.get("x-request-id") ?? nanoid(10);
    const log = logger().child({ reqId, method: req.method, path: new URL(req.url).pathname });
    const start = performance.now();

    try {
      const res = await handler(req, { ...ctx, reqId });
      const headers = new Headers(res.headers);
      if (!headers.has("x-request-id")) headers.set("x-request-id", reqId);
      const cloned = new Response(res.body, {
        status: res.status,
        statusText: res.statusText,
        headers,
      });
      log.info({ status: res.status, durMs: Math.round(performance.now() - start) }, "request");
      return cloned;
    } catch (err) {
      const appErr = toAppError(err);
      // Logging policy:
      //   - 5xx                          → error, with stack
      //   - 4xx                          → warn,  with stack
      //   - silent AppErrors (e.g. 415s) → debug, NO stack
      //
      // Silent errors represent expected conditions (a Drive file we
      // genuinely can't thumbnail). Logging them as warnings drowns out
      // real signal — they get one-line debug entries instead.
      const durMs = Math.round(performance.now() - start);
      if (appErr.silent) {
        log.debug(
          { status: appErr.status, code: appErr.code, message: appErr.message, durMs },
          "request handled",
        );
      } else {
        const logFn = appErr.status >= 500 ? log.error : log.warn;
        logFn.call(
          log,
          { status: appErr.status, code: appErr.code, err: appErr, durMs },
          "request failed",
        );
      }
      const response = appErr.toResponse(reqId);
      response.headers.set("x-request-id", reqId);
      return response;
    }
  };
}

/** Helper for non-AppError JSON responses (success path). */
export function jsonOk<T>(data: T, init?: ResponseInit): NextResponse {
  return NextResponse.json(data, init);
}

export { AppError };

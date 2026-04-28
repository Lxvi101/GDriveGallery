import fs from "node:fs";
import path from "node:path";

import pino, { type Logger as PinoLogger } from "pino";

import { env } from "@/lib/config/env";
import { paths } from "@/lib/config/paths";

/**
 * Application logger.
 *
 * - Development: pretty-printed to stdout via `pino-pretty` transport
 * - Production:  rotated daily JSON to `~/.gdrive-gallery/logs/app.log`
 *                with a 7-day retention window via `pino-roll`
 *
 * All sub-loggers are obtained via `logger.child({ component: "..." })`,
 * which keeps reqIds / file paths in scope for the entire callsite.
 */

let cached: PinoLogger | null = null;

function build(): PinoLogger {
  if (env.NODE_ENV === "production") {
    fs.mkdirSync(paths.logsDir, { recursive: true });
    return pino({
      level: env.LOG_LEVEL,
      base: undefined,
      timestamp: pino.stdTimeFunctions.isoTime,
      transport: {
        targets: [
          {
            target: "pino-roll",
            options: {
              file: path.join(paths.logsDir, "app.log"),
              frequency: "daily",
              mkdir: true,
              size: "20m",
              limit: { count: 7 },
            },
            level: env.LOG_LEVEL,
          },
          { target: "pino/file", options: { destination: 1 }, level: env.LOG_LEVEL },
        ],
      },
    });
  }

  return pino({
    level: env.LOG_LEVEL,
    base: undefined,
    timestamp: pino.stdTimeFunctions.isoTime,
    transport: {
      target: "pino-pretty",
      options: { colorize: true, translateTime: "HH:MM:ss.l", ignore: "pid,hostname" },
    },
  });
}

export function logger(): PinoLogger {
  if (!cached) cached = build();
  return cached;
}

export type Logger = PinoLogger;

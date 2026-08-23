import type { NextConfig } from "next";

const config: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  outputFileTracingRoot: process.cwd(),
  // Native modules + sharp need to stay external in the server bundle so the
  // bundler doesn't try to resolve their addons through Webpack.
  serverExternalPackages: ["better-sqlite3", "sharp", "pino", "pino-roll"],
  images: {
    // We serve our own pre-optimized WebP thumbnails; let next/image trust them.
    unoptimized: true,
  },
  // NOTE: thumbnail Cache-Control is set per-response by the route handler
  // (`/api/thumb/[fileId]`) — long-immutable for real thumbs, short-immutable
  // for the "no preview" placeholder. Centralizing it here would override the
  // route's per-case headers and trap stale entries in the browser cache.
};

export default config;

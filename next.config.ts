import type { NextConfig } from "next";

const config: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Native modules + sharp need to stay external in the server bundle so the
  // bundler doesn't try to resolve their addons through Webpack.
  serverExternalPackages: ["better-sqlite3", "sharp", "pino", "pino-roll"],
  images: {
    // We serve our own pre-optimized WebP thumbnails; let next/image trust them.
    unoptimized: true,
  },
  async headers() {
    return [
      {
        source: "/api/thumb/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
    ];
  },
};

export default config;

# --- Builder -----------------------------------------------------------------
FROM oven/bun:1.3.6 AS builder
WORKDIR /app

# Install deps (cached layer)
COPY package.json bun.lock* ./
RUN bun install --frozen-lockfile

# Build
COPY . .
# Keep the runner copy valid in clean clones even while there are no assets.
RUN mkdir -p public
ENV NODE_ENV=production
RUN bun run build

# --- Runner ------------------------------------------------------------------
FROM oven/bun:1.3.6 AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000

# Native deps (sharp & better-sqlite3 ship prebuilt binaries; we still need
# libstdc++ at runtime).
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*

COPY --from=builder /app/.next         ./.next
COPY --from=builder /app/node_modules  ./node_modules
COPY --from=builder /app/package.json  ./package.json
COPY --from=builder /app/next.config.ts ./next.config.ts
COPY --from=builder /app/public        ./public

# Persistent state lives outside the container by default.
VOLUME ["/data"]
ENV CACHE_DIR=/data/.gdrive-gallery

EXPOSE 3000
CMD ["bun", "run", "start"]

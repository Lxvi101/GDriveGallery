# GDrive Gallery

A sleek, minimalistic, production-grade web viewer for your Google Drive
images and videos.

- **Lightning-fast** thumbnail browsing (disk-cached WebP, immutable HTTP
  caching, virtualized justified-rows masonry)
- **Real-time** new uploads via Drive Changes API → SSE → live grid insertion
- **Hover-to-preview** videos (range-aware proxy, fade-in crossfade)
- **Quick downloads**, lightbox with zoom + pan, full keyboard navigation
- **Dark / light** themes with system default
- Single-user, runs locally; deployable via included Dockerfile

## Stack

Next.js 15 (App Router) · React 19 · TypeScript (strict) · Tailwind CSS 4 ·
Bun · `@tanstack/react-query` · `@tanstack/react-virtual` · `framer-motion` ·
`sharp` · `better-sqlite3` · `googleapis` · `pino`

## Setup

### 1. Create a Google OAuth client

1. Open https://console.cloud.google.com/apis/credentials
2. Create a project (or pick an existing one)
3. Configure the OAuth consent screen (External, scope `drive.readonly`)
4. Create credentials → OAuth client ID → **Web application**
5. Add this Authorized redirect URI:
   `http://localhost:3000/api/auth/google/callback`
6. Copy the Client ID and Client Secret

### 2. Configure the app

```bash
cp .env.example .env.local
# Fill in GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET
```

### 3. Install + run

```bash
bun install
bun run doctor   # sanity-checks env, DB, cache dir
bun run dev      # http://localhost:3000
```

The first time you visit `http://localhost:3000`, you'll be redirected to a
3-step setup wizard:

1. **Connect Google** — sign in & approve read-only Drive access
2. **Scope** — pick "Whole Drive" or a specific folder subtree
3. **Index** — watch the file count climb in real time

After that, the gallery loads. The background sync worker polls Drive every
~10s for changes; new uploads push to the grid via SSE within seconds.

## Production build

```bash
bun run build
bun run start
```

Or via Docker:

```bash
docker build -t gdrive-gallery .
docker run -d -p 3000:3000 \
  -e GOOGLE_CLIENT_ID=... \
  -e GOOGLE_CLIENT_SECRET=... \
  -e APP_BASE_URL=https://your.domain \
  -v gdg-data:/data \
  gdrive-gallery
```

When deploying to a real domain, register a second OAuth redirect URI under
that domain and set `APP_BASE_URL` to it.

## Where data lives

Everything mutable is under `~/.gdrive-gallery/` (configurable via
`CACHE_DIR`):

```
~/.gdrive-gallery/
├── credentials.enc          # AES-256-GCM-encrypted refresh token
├── credentials.salt         # per-install salt for key derivation
├── index.db                 # SQLite — file metadata + sync state
├── cache/thumbs/*.webp      # disk-cached WebP thumbnails
└── logs/app.log             # rotated daily, 7-day retention (prod)
```

To start fresh: `rm -rf ~/.gdrive-gallery && bun run dev` and re-run setup.

## API surface

| Method | Path                        | Notes                              |
| ------ | --------------------------- | ---------------------------------- |
| GET    | `/api/auth/google/start`    | Begin OAuth                        |
| GET    | `/api/auth/google/callback` | OAuth redirect target              |
| GET    | `/api/auth/status`          | `{ authenticated, email?, ... }`   |
| GET    | `/api/drive/folders`        | Folder picker (children of parent) |
| POST   | `/api/setup/scope`          | Persist scope, kick first sync     |
| GET    | `/api/files`                | Cursor-paginated, filterable list  |
| GET    | `/api/files/[id]`           | Single file DTO                    |
| GET    | `/api/thumb/[id]?size=`     | WebP thumbnail (immutable cached)  |
| GET    | `/api/media/[id]`           | Range-aware media stream proxy     |
| GET    | `/api/download/[id]`        | Same as media + Content-Disposition |
| GET    | `/api/events`               | SSE: upsert / delete diffs         |
| POST   | `/api/sync/run`             | Manual full or incremental sync    |
| GET    | `/api/sync/status`          | Sync state snapshot                |
| GET    | `/api/health`               | 200 if DB / cache / sync healthy   |

## Keyboard shortcuts (lightbox)

| Key       | Action       |
| --------- | ------------ |
| `← / →`   | Prev / Next  |
| `Esc`     | Close        |
| `D`       | Download     |
| `I`       | Toggle info  |

## Architecture

```
┌────────────────────────────────────────────────────────────────────────────┐
│                              Browser (React)                               │
│  TanStack Query ──► /api/files (paginated)                                 │
│        ▲       ──► /api/thumb/<id>?size=  (immutable, browser cache)       │
│        │       ──► /api/media/<id>        (range, video hover + lightbox)  │
│   <SSEProvider> ◀── /api/events           (push: upsert / delete)          │
└────────────────────────────────────────────────────────────────────────────┘
              ▲                                                  │
              │                                                  ▼
┌────────────────────────────────────────────────────────────────────────────┐
│                               Next.js server                               │
│  Route Handlers (withRoute wrapper, structured logs, typed errors)         │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐    │
│  │  files repo  │  │ thumb cache  │  │  media proxy │  │   EventBus   │    │
│  │  SQLite WAL  │  │ sharp WebP   │  │  range fwd   │  │  (SSE fan)   │    │
│  └──────┬───────┘  └──────┬───────┘  └──────┬───────┘  └──────▲───────┘    │
│         │                 │                 │                 │            │
│         └────────┬────────┴────────┬────────┘                 │            │
│                  ▼                 ▼                          │            │
│          ┌───────────────┐ ┌────────────────┐                 │            │
│          │   sync worker │ │    googleapis  │                 │            │
│          │  setTimeout   │ │  + retry/limit │                 │            │
│          │  + p-mutex    │ │                │                 │            │
│          └──────┬────────┘ └────────┬───────┘                 │            │
│                 └─────emits─────────┴─────────────────────────┘            │
└────────────────────────────────────────────────────────────────────────────┘
                              │
                              ▼
                  Google Drive REST API v3
```

## Development

```bash
bun run typecheck   # tsc --noEmit
bun run dev         # next dev --turbopack
```

To inspect logs in development:

```bash
bun run dev   # already pretty-prints via pino-pretty
```

In production (`NODE_ENV=production`), logs go to `~/.gdrive-gallery/logs/app.log`
with daily rotation (7-day retention).

## License

Private / personal use.

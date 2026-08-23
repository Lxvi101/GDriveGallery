# GDrive Gallery

> A sleek, self-hosted photo and video viewer for your Google Drive.

GDrive Gallery turns your Drive into a fast, beautiful, locally-cached
photo library. Browse tens of thousands of images and videos in a justified
masonry grid that loads instantly. Hover any video for a muted preview.
Hit ⌘+ to zoom in. Star your favorites. Hide folders you don't want to see.
Run multiple workspaces — one for family photos, one for screenshots, one
for design references — and switch between them in a click.

It's read-only — nothing in your Drive is ever modified. Everything cached
lives on your machine. No third-party servers.

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![CI](https://github.com/Lxvi101/gdrive-gallery/actions/workflows/ci.yml/badge.svg)](.github/workflows/ci.yml)
[![Built with Next.js 15](https://img.shields.io/badge/Next.js-15-black)](https://nextjs.org)
[![Built with Bun](https://img.shields.io/badge/Bun-1.3-fbf0df)](https://bun.sh)

---

## Features

- 🖼️ **Justified masonry grid** with virtualization — 50k+ files scroll smoothly
- ⚡ **Aggressive thumbnail caching**: WebP (or whatever Drive's CDN serves)
  on disk + immutable HTTP caching + a background warmer that pre-generates
  thumbs for the entire index
- 🔍 **iPhone-Photos-style zoom** (⌘+/⌘−) with seven discrete levels,
  persisted to localStorage
- 🎬 **Hover-to-preview videos** — real video element streams in via a
  range-aware proxy after a 300 ms commit timer
- 🪄 **Multiple workspaces** — each is a saved scope with its own exclusions
  and favorites; switching is instant
- ⭐ **Favorites** scoped per workspace
- 🚫 **Folder exclusions** — hide entire folder trees with one click; click
  any tile to surface its parent path and exclude any level upward
- 🔁 **Real-time updates** — Drive Changes API → SSE → live grid insertion;
  new uploads appear within ~10 s
- 🧹 **Cache management** — sidebar shows disk usage; clear orphans or wipe
  everything
- 🔒 **OAuth done right** — refresh token AES-256-GCM-encrypted at rest,
  rotated automatically; nothing ever sent off your machine
- 🌗 **Dark / light themes**, system-aware, with smooth content-aware
  placeholder gradients while thumbs load
- ⌨️ **Full keyboard nav** — arrows, ⌘+/−, D to download, I for info,
  Esc to close — with focus traps and screen-reader announcements
- 🧱 **Production-grade backend** — typed errors, structured logging,
  exponential-backoff retries, rate-limit handling, mutex-guarded sync,
  deduped in-flight requests

## Stack

Next.js 15 (App Router) · React 19 · TypeScript (strict) · Tailwind CSS 4
· Bun · `@tanstack/react-query` · `@tanstack/react-virtual` ·
`framer-motion` · `sharp` · `better-sqlite3` · `googleapis` · `pino`

---

## Quick start

### 1. Create a Google OAuth client

1. Open [Google Cloud Console → Credentials](https://console.cloud.google.com/apis/credentials)
2. Create a project (or pick an existing one)
3. Configure the OAuth consent screen (External, scope `drive.readonly`)
4. Create credentials → OAuth client ID → **Web application**
5. Add this Authorized redirect URI:
   ```
   http://localhost:3000/api/auth/google/callback
   ```
6. Copy the Client ID and Client Secret

### 2. Install + run

```bash
git clone https://github.com/Lxvi101/gdrive-gallery.git
cd gdrive-gallery
cp .env.example .env.local
# fill in GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET

bun install
bun run doctor   # sanity-checks env, DB, cache dir
bun run dev      # http://localhost:3000
```

The first time you visit, you're walked through a 3-step setup wizard:

1. **Connect Google** — sign in & approve read-only Drive access
2. **Create a workspace** — name it; pick "Whole Drive" or a specific folder
   subtree
3. **Index** — watch the file count climb in real time

After that, the gallery loads. The background sync worker polls Drive every
~10 s; new uploads stream in via SSE within seconds. Add more workspaces
later from the toolbar's workspace menu.

### Production build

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
  -e APP_PASSWORD=choose-a-long-random-password \
  -v gdg-data:/data \
  gdrive-gallery
```

When deploying to a real domain, register a second OAuth redirect URI under
that domain and set `APP_BASE_URL` to it. Set `APP_PASSWORD` to enable the
built-in single-password gate, and always put the app behind HTTPS; leave it
unset for local development. For multi-user or internet-facing deployments,
prefer a dedicated authentication proxy or private network.

---

## Where data lives

Everything mutable is under `~/.gdrive-gallery/` (configurable via
`CACHE_DIR`):

```
~/.gdrive-gallery/
├── credentials.enc          # AES-256-GCM-encrypted refresh token
├── credentials.salt         # per-install salt for key derivation
├── index.db                 # SQLite — workspaces, files, favorites,
│                              exclusions, sync state, thumb-cache index
├── cache/thumbs/*.webp      # disk-cached thumbnails
└── logs/app.log             # rotated daily, 7-day retention (prod)
```

To start fresh: `rm -rf ~/.gdrive-gallery && bun run dev` and re-run setup.

---

## Architecture

```
┌────────────────────────────────────────────────────────────────────────────┐
│                              Browser (React)                               │
│  TanStack Query ──► /api/files (paginated, workspace-scoped)               │
│        ▲       ──► /api/thumb/<id>?size=  (immutable, browser cache)       │
│        │       ──► /api/media/<id>        (range, video hover + lightbox)  │
│   <SSEProvider> ◀── /api/events           (push: upsert/delete/invalidate) │
└────────────────────────────────────────────────────────────────────────────┘
              ▲                                                  │
              │                                                  ▼
┌────────────────────────────────────────────────────────────────────────────┐
│                               Next.js server                               │
│  Route Handlers (withRoute wrapper, structured logs, typed errors)         │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐    │
│  │  files repo  │  │ thumb cache  │  │  media proxy │  │   EventBus   │    │
│  │  SQLite WAL  │  │ raw CDN+sharp│  │  range fwd   │  │  (SSE fan)   │    │
│  └──────┬───────┘  └──────┬───────┘  └──────┬───────┘  └──────▲───────┘    │
│         │                 │                 │                 │            │
│         └────────┬────────┴────────┬────────┘                 │            │
│                  ▼                 ▼                          │            │
│          ┌───────────────┐ ┌────────────────┐ ┌──────────────┐│            │
│          │   sync worker │ │    googleapis  │ │ thumb warmer ││            │
│          │  setTimeout   │ │  + retry/limit │ │  bg worker   ││            │
│          │  + p-mutex    │ │                │ │  conc=24     ││            │
│          └──────┬────────┘ └────────┬───────┘ └──────────────┘│            │
│                 └─────emits─────────┴─────────────────────────┘            │
└────────────────────────────────────────────────────────────────────────────┘
                              │
                              ▼
                  Google Drive REST API v3
```

Key design choices:

- **Files index is global**; workspaces filter at query time. Switching
  workspaces is instant — no re-sync needed.
- **Sync runs against the union of every workspace's scope**, so we never
  pull files no workspace cares about.
- **Thumbnail fast path**: Drive's CDN already returns properly-sized
  WebP/JPEG via `=s<N>` URL parameter. We persist the raw bytes and skip
  sharp re-encoding entirely. Sharp only kicks in for videos with broken
  thumbnailLinks (rare) and exotic image formats — and even then we cap
  source size at 25 MB.
- **No video bytes ever cached on disk** — Drive's CDN already serves them
  via a range proxy.
- **Real-time** is one global SSE channel; the client picks events apart
  with selective react-query invalidation by scope.

---

## API surface

| Method | Path                                    | Notes                                     |
| ------ | --------------------------------------- | ----------------------------------------- |
| GET    | `/api/auth/google/start`                | Begin OAuth                               |
| GET    | `/api/auth/google/callback`             | OAuth redirect target                     |
| GET    | `/api/auth/status`                      | `{ authenticated, email?, hasWorkspace }` |
| GET    | `/api/workspaces`                       | List workspaces with active flag          |
| POST   | `/api/workspaces`                       | Create a new workspace                    |
| PATCH  | `/api/workspaces/[id]`                  | Rename / change scope                     |
| DELETE | `/api/workspaces/[id]`                  | Delete (cascade-deletes related rows)     |
| POST   | `/api/workspaces/[id]/activate`         | Switch active workspace                   |
| GET    | `/api/files`                            | Paginated, scoped to active workspace     |
| GET    | `/api/files/[id]`                       | Single file DTO                           |
| GET    | `/api/thumb/[id]?size=`                 | Cached thumbnail (immutable)              |
| GET    | `/api/media/[id]`                       | Range-aware media stream proxy            |
| GET    | `/api/download/[id]`                    | Same as media + Content-Disposition       |
| POST   | `/api/favorites/[id]`                   | Add to active workspace's favorites       |
| DELETE | `/api/favorites/[id]`                   | Remove favorite                           |
| GET    | `/api/exclusions`                       | List workspace's excluded folders         |
| POST   | `/api/exclusions`                       | Exclude a folder                          |
| DELETE | `/api/exclusions/[folderId]`            | Restore a folder                          |
| GET    | `/api/drive/folders?parent=`            | Folder picker                             |
| GET    | `/api/drive/folder/[id]`                | Folder name lookup                        |
| GET    | `/api/drive/folder/[id]/ancestors?max=` | Breadcrumb chain (used by exclude UI)     |
| GET    | `/api/cache/stats`                      | Thumbnail cache totals + breakdown        |
| POST   | `/api/cache/clear`                      | `{ mode: 'all' \| 'orphans' }`            |
| GET    | `/api/events`                           | SSE: upsert / delete / invalidate         |
| POST   | `/api/sync/run`                         | Manual full or incremental sync           |
| GET    | `/api/sync/status`                      | Sync state snapshot                       |
| GET    | `/api/health`                           | 200 if DB / cache / sync healthy          |

---

## Keyboard shortcuts

| Context  | Key        | Action           |
| -------- | ---------- | ---------------- |
| Anywhere | `⌘/Ctrl +` | Zoom in          |
| Anywhere | `⌘/Ctrl -` | Zoom out         |
| Lightbox | `← / →`    | Prev / next      |
| Lightbox | `Esc`      | Close            |
| Lightbox | `D`        | Download         |
| Lightbox | `I`        | Toggle info pane |

---

## Contributing

Issues and pull requests are welcome! Please read [CONTRIBUTING.md](CONTRIBUTING.md)
before opening a PR. The roadmap and good-first-issue ideas live in
[ROADMAP.md](ROADMAP.md).

For security concerns, please follow the disclosure process in
[SECURITY.md](SECURITY.md).

This project follows the [Contributor Covenant Code of Conduct](CODE_OF_CONDUCT.md).

## License

[MIT](LICENSE) © GDrive Gallery contributors

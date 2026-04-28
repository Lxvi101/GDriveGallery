# Contributing to GDrive Gallery

Thanks for considering a contribution! This project aims to be a polished,
production-grade reference for self-hosted media browsing — readable code,
thoughtful UX, and no shortcuts. PRs that move us closer to that bar are
very welcome.

## Code of Conduct

Be excellent to each other. We follow the
[Contributor Covenant](CODE_OF_CONDUCT.md) — by participating you agree to
its terms.

## Getting set up

```bash
git clone https://github.com/USERNAME/gdrive-gallery.git
cd gdrive-gallery
bun install
cp .env.example .env.local   # fill in your Google OAuth credentials
bun run doctor               # sanity-checks env, DB, cache dir
bun run dev                  # http://localhost:3000
```

You'll need a Google Cloud OAuth client — see the
[README](README.md#1-create-a-google-oauth-client) for the steps.

### Useful commands

| Command            | What it does                                 |
| ------------------ | -------------------------------------------- |
| `bun run dev`      | Next.js dev server with Turbopack            |
| `bun run build`    | Production build (`next build`)              |
| `bun run start`    | Start production server                      |
| `bun run typecheck`| `tsc --noEmit` — strict TS check             |
| `bun run doctor`   | Smoke-test env / DB / cache / OAuth          |

## Project layout

```
src/
  app/                    Next.js App Router routes (UI + API)
    (gallery)/            Main gallery shell + page
    setup/                Onboarding wizard
    api/                  Route handlers — see README for surface
  components/             Client React components
    grid/                 Toolbar, MediaTile, virtualized Gallery
    lightbox/             Image / video viewers
    sidebar/              Workspaces / favorites / excluded / cache
    workspace/            Switcher + create dialog
    setup/                Onboarding views
    providers/            Theme / Query / SSE / Zoom contexts
    ui/                   Tiny primitives (Button, Spinner, …)
  lib/
    api/                  Typed fetch client + DTO contracts + withRoute
    auth/                 OAuth client + encrypted credential store
    cache/                Thumbnail cache, warmer, media stream proxy
    config/               Zod-validated env, paths
    db/                   SQLite handle + migrations + repositories
    drive/                Google Drive API wrappers + retry policy
    errors/               Typed error hierarchy
    events/               EventBus + SSE stream builder
    hooks/                React hooks (useZoom, useDriveEvents, …)
    log/                  pino logger
    sync/                 Worker + full/incremental sync + scope resolver
    utils/                Small pure utilities
    workspaces/           Active-workspace helper + DTO mapper
  instrumentation.ts      Boots sync worker + thumb warmer once per process
scripts/
  doctor.ts               Pre-flight diagnostic
```

## Style + conventions

- **TypeScript strict + `noUncheckedIndexedAccess`**. No `any` unless you
  have a comment explaining why.
- **Function-style React components**. No classes. Hooks first.
- **Tailwind 4 with CSS variable design tokens** (see `globals.css`).
  Avoid hardcoded colors — use `bg-surface`, `text-text`, etc.
- **Server modules** (anything under `lib/db`, `lib/auth`, `lib/sync`,
  `lib/cache`, `lib/drive`, `lib/events`) must never be imported from
  client components. The directory split is the boundary.
- **API responses** go through `withRoute()` so every error becomes a
  typed JSON body with `reqId`. Throw `AppError` subclasses — never raw
  `Error` — for anything user-visible.
- **DB queries** live in `lib/db/repositories/*` and are fully parameterised.
  Never interpolate user input into SQL.
- **Comments**: prefer "why" over "what". The code already shows what.

There's no ESLint config yet — Prettier is configured (`.prettierrc`).
We may add Biome later; opinions welcome.

## Architecture notes

A few things that are easy to get wrong if you're new to the code:

### Workspaces

Files are global; workspaces filter at query time via three SQL fragments
in `filesRepo`:

- `WORKSPACE_SCOPE` — file is inside the workspace's scope subtree
- `WORKSPACE_NOT_EXCLUDED` — no parent is in the excluded set
- `WORKSPACE_FAVORITES_ONLY` — favorited (when `favoritesOnly` requested)

Switching workspaces is just an `active_workspace_id` setting change + a
react-query invalidate. **Never** add `workspace_id` to the `files` table
— that breaks the "switch is free" property.

### Sync

There's exactly **one** Drive Changes feed (one global page token). The
sync worker walks the **union** of every workspace's scope on each tick,
resolved by `lib/sync/scope.ts`. Per-workspace descendant sets are cached
in `workspace_scope_descendants` so the runtime filter is a single JOIN.

### Thumbnails

The fast path is **no sharp**. Drive's `thumbnailLink` already serves
properly-sized WebP/JPEG via `=s<N>`; we save the raw bytes plus their
content-type. Sharp is only the fallback for files Drive's CDN can't
thumbnail (very rare for images; we explicitly skip it for videos and
files >25 MB so the warmer never burns bandwidth on doomed downloads).

### SSE invalidation

Mutations that change query state emit `{ type: 'invalidate', scope: ... }`
through the EventBus. The client SSE hook does selective react-query
invalidation by scope. Keep mutations small + explicit about which scope
they invalidate.

## Pull request process

1. Open an issue first for anything non-trivial — saves both of us time
   if the approach needs to change.
2. Fork, branch, make focused commits with a real message body if there's
   anything subtle. One PR per change.
3. Run `bun run typecheck` and `bun run build` before pushing.
4. Update [CHANGELOG.md](CHANGELOG.md) under `## [Unreleased]`.
5. Open the PR with the template filled in (link the issue, list what's
   in/out, paste before/after screenshots for UI changes).
6. CI will type-check + build the PR. Reviews focus on correctness,
   test plan, and whether the change keeps the bar high.

## Reporting bugs

Please include:

- **What you did** (steps to reproduce)
- **What you expected**
- **What happened** (stack trace if applicable)
- **Environment** — OS, Bun version, browser

Logs from `~/.gdrive-gallery/logs/app.log` (or the dev server's stdout)
are extremely helpful.

## Security disclosures

See [SECURITY.md](SECURITY.md). Don't open public issues for
vulnerabilities.

## License

By contributing, you agree your contributions will be licensed under the
[MIT License](LICENSE).

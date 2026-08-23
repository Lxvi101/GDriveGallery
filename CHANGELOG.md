# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- **Optional deployment password lock** via `APP_PASSWORD`. A Next.js
  middleware applies an HTTP Basic Auth gate to dynamic routes while leaving
  static assets and the health check available to infrastructure probes.
- **Workspaces** — multiple saved scopes with per-workspace exclusions and
  favorites. Toolbar workspace switcher + sidebar list with quick activate
  and delete. Files index is global; switching is instant (no re-sync).
- **Favorites** — star tile button with optimistic update. URL-driven
  `Favorites only` filter in the toolbar and sidebar. Per-workspace counts
  rendered next to each workspace.
- **iPhone-Photos-style zoom** — ⌘+/⌘− shortcuts and toolbar buttons with
  seven discrete levels (110, 150, 200, 260, 340, 460, 620 px row height).
  Persisted to `localStorage`.
- **Cache management** — sidebar section with on-disk size, per-size
  breakdown, "Clear orphans" and "Clear all" actions.
- **Sidebar restructure** — independent scroll container that resets to top
  on open. Sections: Workspaces · Filters · Excluded folders · Cache.
- **Click-tile-to-exclude-parent**: hover any tile, click the folder-slash
  icon, see the file's parent + up to 3 ancestors as a tree, click any
  level to exclude that subtree. Toast carries an inline Undo.
- **Production-grade OSS scaffolding**: `LICENSE` (MIT), `CONTRIBUTING.md`,
  `CODE_OF_CONDUCT.md`, `SECURITY.md`, `ROADMAP.md`, GitHub issue / PR
  templates, CI workflow.

### Changed

- **Sync engine** drives the union of every workspace's scope instead of a
  single global scope. New `lib/sync/scope.ts` resolves and caches each
  workspace's descendant set.
- **Files API** is workspace-aware: `/api/files` filters by the active
  workspace's scope, exclusions, and (optionally) favorites at SQL level
  via SQLite JSON1 + a single JOIN.
- **Setup wizard** creates a workspace via `POST /api/workspaces` instead
  of the now-removed `/api/setup/scope`. The wizard now asks for a
  workspace name.
- **`AuthStatus`** DTO replaces `scopeMode/scopeFolderId/scopeFolderName`
  with a single `hasWorkspace` boolean.

### Performance

- **Thumbnail fast path skips sharp re-encoding** when Drive's CDN already
  returns a properly-sized image. New `content_type` column in `thumb_cache`
  preserves the real MIME type.
- **Warmer concurrency raised to 24** (from 6) and now skips `alt=media`
  for video files and >25 MB sources, eliminating the worst-case "download
  100 MB to fail in sharp" pathology.
- **8-second timeout on `thumbnailLink` fetches** prevents stalled CDN
  connections from blocking warmer slots.
- **`UnsupportedMediaError → 415`** so the warmer never retries genuinely
  un-thumbnailable files.

### Database

- **Migration v3** — `thumb_cache.content_type` column.
- **Migration v4** — `workspaces`, `workspace_scope_descendants`,
  `favorites` tables; per-workspace `workspace_id` columns on
  `excluded_folders` and `excluded_descendants`. Existing data is migrated
  into a "default" workspace named "My Library". Legacy
  `settings.scope_*` keys are retained for the migration but no longer
  read by the runtime.

### Removed

- **`POST /api/setup/scope`** — superseded by `POST /api/workspaces`.
- **`settingsRepo.getScope/setScope/clearScope`** — superseded by
  `workspacesRepo` + `getActiveWorkspace()`.

## [0.1.0] - 2026-04-27

Initial release. Single-user Google Drive media browser with a
masonry grid, hover-preview videos, lightbox, real-time SSE updates,
folder exclusions, OAuth setup wizard, and a background thumbnail warmer.

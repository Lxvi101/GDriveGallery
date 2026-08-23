# Roadmap

A living list of features, polish, and known gaps. Ordered roughly by
priority — items at the top are the most likely to land soonest. PRs
welcome on anything here. If you want to tackle something, open an issue
first so we can discuss approach.

> Status legend: 🚧 in progress · 🟢 good first issue · 🔴 needs design
> first · ⚙️ infra/refactor · ✨ feature

## Near-term

### Bugs / polish

- [ ] **Restore focus to the previously-active tile after closing the
      lightbox** ✨ — the lightbox already saves the previously-focused
      element; we just don't return focus to it on close in all paths.
- [ ] **Sticky toolbar shadow** when scrolled past the first row 🟢
- [ ] **Skeleton tile shimmer** that matches the tile's deterministic
      placeholder color instead of a flat gray 🟢
- [ ] **Better error empty state** when Drive returns 403 (workspace
      scope folder was deleted upstream)
- [ ] **Pinch-to-zoom** in the lightbox image view — touch-screen path
      is not yet wired

### UX

- [ ] **Drag-to-multi-select** tiles for bulk favorite / bulk add to
      exclusion (right-click → "Hide containing folder for all selected")
      🔴 needs interaction design
- [ ] **Quick-look on tile hover** — show file name / date overlay as a
      subtle bottom strip after a 600 ms hover
- [ ] **Pinch-zoom on touch devices** to drive the same `useZoom`
      controller we use for ⌘+/⌘-
- [ ] **Keyboard navigation in the grid** — arrow keys to move tile
      focus, Enter to open lightbox 🟢

### Performance

- [ ] **Pre-warm thumbs only for the active workspace's scope** to avoid
      generating thumbs no current workspace will ever show ⚙️
- [ ] **Configurable warmer concurrency** via env (`THUMB_WARMER_CONCURRENCY`)
- [ ] **HTTP/2 server push hints** for the first 12 thumbs on the gallery
      page 🔴 needs measurement first

### Backend / DX

- [ ] **`bun test` setup** with at least repository-layer tests 🟢
- [ ] **Biome** for lint + format (replace Prettier alone)
- [ ] **Migration `down` scripts** so schema rollbacks are possible in dev
- [ ] **Per-workspace `last_full_sync_at`** for accurate "fresh enough"
      indicators in the workspace switcher
- [ ] **OpenAPI / typed-route generator** so `lib/api/client.ts` can be
      auto-generated from route handler types

## Medium-term

### Features

- [ ] **Albums** (manual collections within a workspace) ✨ 🔴
- [ ] **Tags** with auto-suggest from filename / EXIF
- [ ] **Slideshow mode** with timer + ken-burns effect
- [ ] **EXIF data panel** in the lightbox
- [ ] **Map view** when GPS metadata is present
- [ ] **Smart albums**: "videos from last month", "screenshots", "selfies"
- [ ] **Side-panel preview** when hovering a tile (no click required)
- [ ] **Multi-account support** (sign in with multiple Google accounts; one
      account per workspace)

### Integrations

- [ ] **Apple Photos / iCloud import** as an alternative source backend
- [ ] **Local-folder backend** so non-Google users can use this on a NAS
- [ ] **OneDrive backend** with the same workspace abstractions

### Production

- [ ] **Multi-user mode** with per-user workspaces — needs proper auth
      layer 🔴
- [ ] **Postgres adapter** for shared deployments (currently SQLite only)
- [ ] **S3-compatible blob storage** for thumb cache so multiple app
      instances can share

## Done

- [x] Workspaces with per-workspace scopes, exclusions, favorites
- [x] iPhone-Photos-style zoom (⌘+/⌘− with seven discrete levels)
- [x] Cache management UI (stats + clear orphans / clear all)
- [x] Background thumbnail warmer (concurrency 24)
- [x] Click-tile-to-exclude-parent with breadcrumb popover
- [x] Per-workspace exclusion filtering at SQL level
- [x] Skip alt=media for video files (the big perf win)
- [x] Light/dark themes
- [x] Lightbox with ⌘ keyboard nav, focus trap, info pane, undo

## Open questions

- **Should favorites be global or workspace-scoped?** Currently per-workspace.
  Other UX is reasonable.
- **Should we support shared Drives** (`includeItemsFromAllDrives`)?
  Currently disabled.
- **Is sharp pulling its weight** given the new fast path bypasses it?
  We could drop the dependency entirely if we're OK losing the alt=media
  fallback for HEIC/raw.

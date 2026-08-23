"use client";

import { memo, useState } from "react";

import { TileActions } from "./TileActions";
import { TileContextMenu } from "./TileContextMenu";
import { VideoPreview } from "./VideoPreview";
import { cn } from "@/lib/utils/cn";
import { formatDuration } from "@/lib/utils/formatDuration";
import { placeholderColor } from "@/lib/utils/placeholderColor";
import type { FileDTO } from "@/lib/api/types";

export interface MediaTileProps {
  file: FileDTO;
  width: number;
  height: number;
  /** First-paint priority (eager, no fade-in delay). */
  priority?: boolean;
  onOpen: (id: string) => void;
}

/** Pick the smallest thumb size whose pixel width comfortably covers the tile. */
function pickThumbSize(width: number): 320 | 640 | 1280 {
  // Account for high-DPI screens
  const dpr = typeof window === "undefined" ? 2 : Math.min(window.devicePixelRatio || 1, 2);
  const target = width * dpr;
  if (target <= 320) return 320;
  if (target <= 640) return 640;
  return 1280;
}

export const MediaTile = memo(function MediaTile({
  file,
  width,
  height,
  priority,
  onOpen,
}: MediaTileProps) {
  const [hover, setHover] = useState(false);
  const [imgLoaded, setImgLoaded] = useState(false);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const size = pickThumbSize(width);
  const thumbSrc = `${file.thumbUrl}?size=${size}`;
  const placeholder = placeholderColor(file.id);

  return (
    // Why <div role="button"> instead of <button>: TileActions renders <a> /
    // <button> elements inside this surface (download, open-in-Drive,
    // lightbox-trigger), and HTML disallows interactive descendants of a
    // <button>. The div + role="button" + tabIndex + keyboard handler pattern
    // gives us identical accessibility semantics with valid nesting.
    <div
      role="button"
      tabIndex={0}
      onClick={() => onOpen(file.id)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen(file.id);
        }
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        setMenu({ x: e.clientX, y: e.clientY });
      }}
      onPointerEnter={() => setHover(true)}
      onPointerLeave={() => setHover(false)}
      onFocus={() => setHover(true)}
      onBlur={() => setHover(false)}
      aria-label={`Open ${file.name}`}
      className={cn(
        "group relative block w-full cursor-pointer overflow-hidden rounded-[var(--radius-md)]",
        "bg-surface ring-accent ring-0 transition-all duration-200 ease-out",
        "motion-safe:hover:scale-[1.015] motion-safe:focus-visible:scale-[1.015]",
        "hover:shadow-[var(--shadow-elevated)] focus-visible:ring-2",
      )}
      style={{
        width,
        height,
        background: placeholder,
      }}
    >
      {/* Layered loading strategy:
          - Layer 0: deterministic-color gradient (already on the wrapper bg)
          - Layer 1: 64 px preview blurred up to fill the tile (loads in
            ~1 RTT, ~2-5 KB per file). The background warmer keeps these
            warm so this is almost always an immediate cache hit.
          - Layer 2: full-resolution thumbnail; fades in once decoded.
          We use plain <img> instead of next/image because the backend
          already serves fully-optimized WebP. */}
      {!imgLoaded && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={`${file.thumbUrl}?size=64`}
          alt=""
          aria-hidden
          loading={priority ? "eager" : "lazy"}
          decoding="async"
          draggable={false}
          className="absolute inset-0 h-full w-full scale-110 object-cover blur-md"
        />
      )}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={thumbSrc}
        alt={file.name}
        loading={priority ? "eager" : "lazy"}
        decoding="async"
        draggable={false}
        onLoad={() => setImgLoaded(true)}
        className={cn(
          "absolute inset-0 h-full w-full object-cover",
          "transition-opacity duration-300 ease-out",
          imgLoaded ? "opacity-100" : "opacity-0",
        )}
        width={width}
        height={height}
      />

      {/* Video hover preview overlays the still */}
      {file.kind === "video" && (
        <VideoPreview src={file.mediaUrl} poster={thumbSrc} active={hover} />
      )}

      {/* Subtle bottom gradient for legibility of badge / actions */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-black/55 to-transparent opacity-0 transition-opacity duration-150 group-focus-within:opacity-100 group-hover:opacity-100" />

      {file.kind === "video" && (
        <span className="pointer-events-none absolute right-1.5 bottom-1.5 inline-flex items-center gap-1 rounded-[var(--radius-sm)] bg-black/65 px-1.5 py-0.5 font-mono text-[10px] tracking-tight text-white/95 backdrop-blur-sm">
          <PlayBadgeIcon />
          {formatDuration(file.durationMs)}
        </span>
      )}

      <TileActions file={file} onOpen={() => onOpen(file.id)} tileWidth={width} />

      {menu && (
        <TileContextMenu
          file={file}
          position={menu}
          onClose={() => setMenu(null)}
          onOpen={() => onOpen(file.id)}
        />
      )}
    </div>
  );
});

function PlayBadgeIcon() {
  return (
    <svg width="8" height="8" viewBox="0 0 8 8" aria-hidden>
      <path d="M1.5 0.5l5.5 3.5-5.5 3.5z" fill="currentColor" />
    </svg>
  );
}

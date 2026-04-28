"use client";

import { useEffect, useRef, useState } from "react";

interface VideoPreviewProps {
  src: string;
  poster: string;
  /** Whether the parent tile is currently being hovered. */
  active: boolean;
  /** ms before we commit to loading the video; cancels if the cursor leaves first. */
  hoverDelayMs?: number;
}

/**
 * Crossfading hover-preview video.
 *
 * - Mounts a `<video>` lazily after the user has hovered for `hoverDelayMs`.
 * - Crossfades in once the first frame is decoded; bandwidth before that is
 *   metadata-only (`preload="metadata"`).
 * - On `active=false`, fades the video back out and unmounts shortly after.
 *
 * The poster is rendered by the parent Tile (we only own the video element).
 */
export function VideoPreview({ src, poster, active, hoverDelayMs = 250 }: VideoPreviewProps) {
  const [mounted, setMounted] = useState(false);
  const [visible, setVisible] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const commitTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const unmountTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (active) {
      if (unmountTimer.current) {
        clearTimeout(unmountTimer.current);
        unmountTimer.current = null;
      }
      if (!mounted) {
        commitTimer.current = setTimeout(() => setMounted(true), hoverDelayMs);
      }
    } else {
      if (commitTimer.current) {
        clearTimeout(commitTimer.current);
        commitTimer.current = null;
      }
      setVisible(false);
      // Unmount after fade-out so the next hover starts crisp.
      unmountTimer.current = setTimeout(() => {
        setMounted(false);
        videoRef.current?.pause();
      }, 300);
    }
    return () => {
      if (commitTimer.current) clearTimeout(commitTimer.current);
    };
  }, [active, mounted, hoverDelayMs]);

  if (!mounted) return null;
  return (
    <video
      ref={videoRef}
      src={src}
      poster={poster}
      muted
      loop
      playsInline
      autoPlay
      preload="metadata"
      onLoadedData={() => setVisible(true)}
      className="absolute inset-0 h-full w-full object-cover transition-opacity duration-300"
      style={{ opacity: visible ? 1 : 0 }}
      // Don't expose to AT — the still poster + duration badge already convey content.
      aria-hidden
    />
  );
}

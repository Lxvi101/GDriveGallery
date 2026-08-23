"use client";

import { AnimatePresence, motion } from "framer-motion";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useQueryClient, type InfiniteData } from "@tanstack/react-query";

import { useGalleryFilters } from "@/components/grid/Toolbar";
import { useKeyboard } from "@/lib/hooks/useKeyboard";
import { api } from "@/lib/api/client";
import type { FileDTO, FilesPage } from "@/lib/api/types";
import { IconButton } from "@/components/ui/IconButton";
import { InfoPane } from "@/components/lightbox/InfoPane";

// Dynamic-import the heavier views so the gallery's first paint stays light.
const ImageView = dynamic(() => import("./ImageView").then((m) => m.ImageView), {
  ssr: false,
});
const VideoView = dynamic(() => import("./VideoView").then((m) => m.VideoView), {
  ssr: false,
});

// Focus trap is a client-only library; only loaded when the lightbox actually opens.
const FocusTrap = dynamic(
  () => import("focus-trap-react").then((m) => ({ default: m.FocusTrap })),
  { ssr: false },
);

interface LightboxProps {
  openId: string | null;
}

/**
 * Modal media viewer.
 *
 * - Driven by `?id=` URL state — so back-button closes the overlay.
 * - Pulls the FileDTO from the react-query infinite cache when possible
 *   (instant), falls back to a single fetch otherwise.
 * - Keyboard: ←/→ prev/next, D download, I toggle info, Esc close.
 * - Focus-trapped while open; restores focus to the previously-focused
 *   element on close.
 */
export function Lightbox({ openId }: LightboxProps) {
  const router = useRouter();
  const qc = useQueryClient();
  const { filters } = useGalleryFilters();

  const [showInfo, setShowInfo] = useState(false);
  const [activeFile, setActiveFile] = useState<FileDTO | null>(null);

  // The flat list from the cache used to walk prev/next without an extra fetch
  const cachedItems = useMemo<FileDTO[]>(() => {
    const data = qc.getQueryData<InfiniteData<FilesPage>>(["files", filters]);
    if (!data) return [];
    const seen = new Set<string>();
    const out: FileDTO[] = [];
    for (const page of data.pages) {
      for (const it of page.items) {
        if (!seen.has(it.id)) {
          seen.add(it.id);
          out.push(it);
        }
      }
    }
    return out;
  }, [qc, filters, openId]);

  const cachedIndex = openId ? cachedItems.findIndex((f) => f.id === openId) : -1;

  // Resolve activeFile whenever openId changes
  useEffect(() => {
    let cancelled = false;
    if (!openId) {
      setActiveFile(null);
      return;
    }
    const cached = cachedItems.find((f) => f.id === openId);
    if (cached) {
      setActiveFile(cached);
      return;
    }
    api.file(openId).then(
      (f) => !cancelled && setActiveFile(f),
      () => !cancelled && setActiveFile(null),
    );
    return () => {
      cancelled = true;
    };
  }, [openId, cachedItems]);

  // Restore focus on close
  useEffect(() => {
    if (!openId) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    return () => {
      previouslyFocused?.focus?.({ preventScroll: true });
    };
  }, [openId]);

  // Lock body scroll while open
  useEffect(() => {
    if (!openId) return;
    const original = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = original;
    };
  }, [openId]);

  const close = () => {
    const usp = new URLSearchParams(window.location.search);
    usp.delete("id");
    const next = usp.toString();
    router.push(next ? `/?${next}` : "/", { scroll: false });
  };

  const navigate = (direction: -1 | 1) => {
    if (cachedIndex < 0) return;
    const next = cachedIndex + direction;
    if (next < 0 || next >= cachedItems.length) return;
    const target = cachedItems[next]!;
    const usp = new URLSearchParams(window.location.search);
    usp.set("id", target.id);
    router.push(`/?${usp.toString()}`, { scroll: false });
  };

  useKeyboard(
    {
      Escape: () => close(),
      ArrowLeft: () => navigate(-1),
      ArrowRight: () => navigate(1),
      d: () => activeFile && triggerDownload(activeFile),
      D: () => activeFile && triggerDownload(activeFile),
      i: () => setShowInfo((v) => !v),
      I: () => setShowInfo((v) => !v),
    },
    !!openId,
  );

  return (
    <AnimatePresence>
      {openId && (
        <FocusTrap
          focusTrapOptions={{
            allowOutsideClick: true,
            escapeDeactivates: false,
            initialFocus: false,
            returnFocusOnDeactivate: true,
          }}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={activeFile?.name ?? "Media viewer"}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-50 flex bg-black/85 backdrop-blur-md"
            onClick={(e) => {
              // Click on the backdrop (not on a child) closes
              if (e.target === e.currentTarget) close();
            }}
          >
            {/* Top control strip — z-index above the flex-1 content so it receives clicks (content fills the viewport) */}
            <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex h-14 items-center justify-between gap-2 px-4">
              <div className="pointer-events-auto truncate font-mono text-xs text-white/70">
                {activeFile?.name}
              </div>
              <div className="pointer-events-auto flex items-center gap-1">
                <IconButton
                  aria-label="Toggle info"
                  onClick={() => setShowInfo((v) => !v)}
                  className="!text-white/85 hover:!bg-white/10 hover:!text-white"
                >
                  <InfoIcon />
                </IconButton>
                {activeFile && (
                  <a
                    href={activeFile.downloadUrl}
                    download={activeFile.name}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-white/85 hover:bg-white/10 hover:text-white"
                    aria-label="Download"
                    title="Download (D)"
                  >
                    <DownloadIcon />
                  </a>
                )}
                <IconButton
                  aria-label="Close"
                  onClick={close}
                  className="!text-white/85 hover:!bg-white/10 hover:!text-white"
                >
                  <CloseIcon />
                </IconButton>
              </div>
            </div>

            {/* Prev/next arrows (desktop) */}
            {cachedIndex > 0 && <NavArrow direction="left" onClick={() => navigate(-1)} />}
            {cachedIndex >= 0 && cachedIndex < cachedItems.length - 1 && (
              <NavArrow direction="right" onClick={() => navigate(1)} />
            )}

            {/* Content */}
            <div className="flex flex-1 items-stretch justify-stretch">
              <div className="relative flex flex-1 items-center justify-center p-12">
                {activeFile ? (
                  activeFile.kind === "image" ? (
                    <ImageView file={activeFile} />
                  ) : (
                    <VideoView file={activeFile} />
                  )
                ) : (
                  <span className="text-sm text-white/60">Loading…</span>
                )}
              </div>
              {showInfo && activeFile && <InfoPane file={activeFile} />}
            </div>
          </motion.div>
        </FocusTrap>
      )}
    </AnimatePresence>
  );
}

function triggerDownload(file: FileDTO) {
  const a = document.createElement("a");
  a.href = file.downloadUrl;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function NavArrow({ direction, onClick }: { direction: "left" | "right"; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={direction === "left" ? "Previous (←)" : "Next (→)"}
      onClick={onClick}
      className={`absolute top-1/2 z-10 flex h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white opacity-0 backdrop-blur-md transition-opacity duration-150 hover:bg-white/20 hover:opacity-100 focus-visible:opacity-100 ${
        direction === "left" ? "left-3" : "right-3"
      }`}
      tabIndex={0}
    >
      <svg width="14" height="14" viewBox="0 0 14 14">
        {direction === "left" ? (
          <path
            d="M9 2L4 7l5 5"
            stroke="currentColor"
            strokeWidth="2"
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ) : (
          <path
            d="M5 2l5 5-5 5"
            stroke="currentColor"
            strokeWidth="2"
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
      </svg>
    </button>
  );
}

function CloseIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14">
      <path d="M3 3l8 8M11 3l-8 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}
function DownloadIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
      <path
        d="M7 1.5v8M3.5 6L7 9.5 10.5 6M2 12.5h10"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
function InfoIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
      <circle cx="7" cy="7" r="5.5" stroke="currentColor" strokeWidth="1.5" />
      <path d="M7 6v4M7 4v.01" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

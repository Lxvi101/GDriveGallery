"use client";

import { useRef, useState } from "react";

import { ExcludeParentPopover } from "@/components/grid/ExcludeParentPopover";
import { IconButton } from "@/components/ui/IconButton";
import type { FileDTO } from "@/lib/api/types";

interface Props {
  file: FileDTO;
  onOpen: () => void;
}

/** Hover overlay action cluster (download / hide-folder / open-in-Drive / lightbox). */
export function TileActions({ file, onOpen }: Props) {
  const hideFolderBtnRef = useRef<HTMLButtonElement | null>(null);
  const [popoverOpen, setPopoverOpen] = useState(false);

  return (
    <>
      <div
        // While the popover is open, force the cluster to stay visible so the
        // user can see what they're acting on as the popover floats above.
        data-popover-open={popoverOpen ? "" : undefined}
        className="pointer-events-auto absolute top-1.5 right-1.5 flex gap-0.5 rounded-[var(--radius-sm)] bg-black/55 p-0.5 opacity-0 backdrop-blur-sm transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100 data-[popover-open]:opacity-100"
      >
        <a
          href={file.downloadUrl}
          download={file.name}
          aria-label={`Download ${file.name}`}
          title="Download"
          className="inline-flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] text-white/85 transition-colors hover:bg-white/10 hover:text-white"
          onClick={(e) => e.stopPropagation()}
        >
          <DownloadIcon />
        </a>
        <button
          ref={hideFolderBtnRef}
          type="button"
          aria-label="Hide containing folder"
          aria-haspopup="menu"
          aria-expanded={popoverOpen}
          title="Hide containing folder"
          className="inline-flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] text-white/85 transition-colors hover:bg-white/10 hover:text-white"
          onClick={(e) => {
            e.stopPropagation();
            setPopoverOpen((v) => !v);
          }}
        >
          <FolderHideIcon />
        </button>
        <a
          href={`https://drive.google.com/file/d/${file.id}/view`}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Open ${file.name} in Drive`}
          title="Open in Drive"
          className="inline-flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] text-white/85 transition-colors hover:bg-white/10 hover:text-white"
          onClick={(e) => e.stopPropagation()}
        >
          <ExternalIcon />
        </a>
        <IconButton
          aria-label={`View ${file.name}`}
          title="View"
          onClick={(e) => {
            e.stopPropagation();
            onOpen();
          }}
          className="!h-7 !w-7 !text-white/85 hover:!bg-white/10 hover:!text-white"
        >
          <ExpandIcon />
        </IconButton>
      </div>

      {popoverOpen && (
        <ExcludeParentPopover
          parents={file.parents}
          fileName={file.name}
          anchorRef={hideFolderBtnRef}
          onClose={() => setPopoverOpen(false)}
        />
      )}
    </>
  );
}

function DownloadIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
      <path d="M7 1.5v8M3.5 6L7 9.5 10.5 6M2 12.5h10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
function FolderHideIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
      <path
        d="M1.5 3.5a1 1 0 0 1 1-1h2.6a1 1 0 0 1 .8.4l.5.7a1 1 0 0 0 .8.4h4.3a1 1 0 0 1 1 1V11a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1V3.5z"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      {/* slash through to read as 'hide' */}
      <path d="M1 13L13 1" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}
function ExternalIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
      <path d="M5 2H2v10h10V9M8 2h4v4M12 2L7 7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
function ExpandIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
      <path d="M2 5V2h3M9 2h3v3M12 9v3H9M5 12H2V9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

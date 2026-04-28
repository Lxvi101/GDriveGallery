"use client";

import { useRef, useState } from "react";

import { ExcludeParentPopover } from "@/components/grid/ExcludeParentPopover";
import { formatBytes } from "@/lib/utils/formatBytes";
import { formatDuration } from "@/lib/utils/formatDuration";
import type { FileDTO } from "@/lib/api/types";

export function InfoPane({ file }: { file: FileDTO }) {
  const hideBtnRef = useRef<HTMLButtonElement | null>(null);
  const [popoverOpen, setPopoverOpen] = useState(false);

  return (
    <aside className="w-[260px] flex-shrink-0 border-l border-border bg-surface p-4 text-xs text-text-muted">
      <h3 className="mb-3 break-words font-mono text-sm text-text">{file.name}</h3>
      <Row k="Type" v={file.mimeType} />
      <Row k="Kind" v={file.kind} />
      <Row k="Size" v={formatBytes(file.size)} />
      {file.width && file.height && <Row k="Dimensions" v={`${file.width} × ${file.height}`} />}
      {file.kind === "video" && file.durationMs && (
        <Row k="Duration" v={formatDuration(file.durationMs)} />
      )}
      <Row k="Modified" v={new Date(file.modifiedTime).toLocaleString()} />
      <Row k="Created" v={new Date(file.createdTime).toLocaleString()} />
      <div className="mt-4 flex flex-col gap-1">
        <a
          href={file.downloadUrl}
          download={file.name}
          className="text-accent underline-offset-2 hover:underline"
        >
          Download
        </a>
        <a
          href={`https://drive.google.com/file/d/${file.id}/view`}
          target="_blank"
          rel="noopener noreferrer"
          className="text-accent underline-offset-2 hover:underline"
        >
          Open in Drive ↗
        </a>
        <button
          ref={hideBtnRef}
          type="button"
          onClick={() => setPopoverOpen((v) => !v)}
          className="self-start text-left text-danger underline-offset-2 hover:underline"
          aria-haspopup="menu"
          aria-expanded={popoverOpen}
          disabled={file.parents.length === 0}
          title={
            file.parents.length === 0 ? "No containing folder available" : "Hide containing folder"
          }
        >
          Hide containing folder…
        </button>
      </div>

      {popoverOpen && (
        <ExcludeParentPopover
          parents={file.parents}
          fileName={file.name}
          anchorRef={hideBtnRef}
          onClose={() => setPopoverOpen(false)}
        />
      )}
    </aside>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="mb-1.5 grid grid-cols-[80px_1fr] gap-2">
      <span className="text-text-faint">{k}</span>
      <span className="break-words text-text">{v}</span>
    </div>
  );
}

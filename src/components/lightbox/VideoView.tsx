"use client";

import type { FileDTO } from "@/lib/api/types";

export function VideoView({ file }: { file: FileDTO }) {
  return (
    <div className="flex h-full w-full items-center justify-center">
      {/* Native controls give the user the full UA video UX (PIP, captions, etc.). */}
      <video
        key={file.id}
        src={file.mediaUrl}
        poster={`${file.thumbUrl}?size=1280`}
        controls
        autoPlay
        playsInline
        preload="metadata"
        className="max-h-full max-w-full"
      />
    </div>
  );
}

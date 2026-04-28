import type { FileDTO } from "@/lib/api/types";

/**
 * Justified-rows ("Flickr-style") layout.
 *
 * Greedy: pack items into a row until adding one more would force the row
 * height below `targetHeight`. Then scale the row to exactly fill `width`.
 * Last row is left-aligned at `targetHeight` (not stretched).
 *
 * Output is broken into chunks of `chunkSize` rows, each with a measured
 * pixel height. The chunks are what we feed into `@tanstack/react-virtual`,
 * giving us a smooth window over an arbitrarily large item count.
 */

export interface PositionedTile {
  file: FileDTO;
  width: number;
  height: number;
  /** Pixel offset from the LEFT of its row. */
  x: number;
}

export interface LayoutRow {
  height: number;
  tiles: PositionedTile[];
}

export interface LayoutChunk {
  /** Pixel height of this chunk including the trailing gap. */
  height: number;
  rows: LayoutRow[];
  /** Index of the first row in this chunk. */
  startRowIndex: number;
}

export interface LayoutResult {
  chunks: LayoutChunk[];
  totalHeight: number;
  totalRows: number;
}

interface LayoutOptions {
  containerWidth: number;
  targetHeight: number;
  gap: number;
  /** Rows per chunk for virtualization. Smaller = finer scrubbing, more overhead. */
  chunkSize?: number;
}

/** Default aspect ratio when a file has no dimensions metadata. */
const FALLBACK_ASPECT = 4 / 3;

function aspectOf(file: FileDTO): number {
  if (file.width && file.height && file.width > 0 && file.height > 0) {
    const a = file.width / file.height;
    // Clamp absurd aspect ratios (e.g. 50:1 panoramas) so they don't dominate a row
    return Math.min(Math.max(a, 0.4), 3.5);
  }
  return FALLBACK_ASPECT;
}

export function layoutTiles(items: FileDTO[], opts: LayoutOptions): LayoutResult {
  const { containerWidth, targetHeight, gap, chunkSize = 12 } = opts;
  if (containerWidth <= 0 || items.length === 0) {
    return { chunks: [], totalHeight: 0, totalRows: 0 };
  }

  const rows: LayoutRow[] = [];
  let buffer: FileDTO[] = [];
  let bufferAspectSum = 0;

  const flush = (isLast = false) => {
    if (buffer.length === 0) return;
    const totalAspect = bufferAspectSum;
    const gapsWidth = gap * (buffer.length - 1);
    // height = (containerWidth - gapsWidth) / totalAspect
    let rowHeight = (containerWidth - gapsWidth) / totalAspect;
    if (isLast) rowHeight = Math.min(rowHeight, targetHeight);

    let xCursor = 0;
    const tiles: PositionedTile[] = buffer.map((file) => {
      const w = aspectOf(file) * rowHeight;
      const tile: PositionedTile = {
        file,
        width: Math.floor(w),
        height: Math.floor(rowHeight),
        x: Math.floor(xCursor),
      };
      xCursor += w + gap;
      return tile;
    });

    rows.push({ height: Math.floor(rowHeight), tiles });
    buffer = [];
    bufferAspectSum = 0;
  };

  for (const item of items) {
    buffer.push(item);
    bufferAspectSum += aspectOf(item);
    const projectedHeight =
      (containerWidth - gap * (buffer.length - 1)) / bufferAspectSum;
    if (projectedHeight <= targetHeight) {
      flush(false);
    }
  }
  flush(true);

  // Group rows into chunks
  const chunks: LayoutChunk[] = [];
  let yCursor = 0;
  for (let i = 0; i < rows.length; i += chunkSize) {
    const chunkRows = rows.slice(i, i + chunkSize);
    let chunkHeight = 0;
    for (let r = 0; r < chunkRows.length; r++) {
      chunkHeight += chunkRows[r]!.height;
      if (r < chunkRows.length - 1) chunkHeight += gap;
    }
    // Trailing gap between chunks (so consecutive chunks are visually one grid)
    const trailing = i + chunkRows.length < rows.length ? gap : 0;
    chunks.push({ height: chunkHeight + trailing, rows: chunkRows, startRowIndex: i });
    yCursor += chunkHeight + trailing;
  }

  return { chunks, totalHeight: yCursor, totalRows: rows.length };
}

/** Pick a "feels right" target row height for the given viewport width. */
export function pickTargetHeight(width: number): number {
  if (width < 480) return 180;
  if (width < 768) return 220;
  if (width < 1280) return 260;
  if (width < 1920) return 300;
  return 320;
}

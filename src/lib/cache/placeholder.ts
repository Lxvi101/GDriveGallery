/**
 * Inline SVG "no preview" placeholder served when a file is in the index
 * but Drive has no thumbnail for it (e.g. videos with no thumbnailLink,
 * exotic raw camera formats). Sized to match the requested thumbnail size
 * so the tile layout stays correct.
 *
 * Stable for a given size — the route can mark it `immutable` and the
 * browser will never re-request it. Tiny (~400 B) so neither bandwidth
 * nor on-disk cost is a concern.
 */
export function noPreviewSvg(size: number): string {
  // Centered icon (rounded rect with a film-strip slash) at ~30% the box.
  const icon = Math.max(24, Math.round(size * 0.32));
  const cx = size / 2;
  const cy = size / 2;
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#1a1a1a"/>
      <stop offset="100%" stop-color="#262626"/>
    </linearGradient>
  </defs>
  <rect width="${size}" height="${size}" fill="url(#g)"/>
  <g transform="translate(${cx - icon / 2} ${cy - icon / 2})" opacity="0.45">
    <rect x="${icon * 0.06}" y="${icon * 0.18}" width="${icon * 0.88}" height="${icon * 0.64}" rx="${icon * 0.06}" fill="none" stroke="#9ca3af" stroke-width="${Math.max(1, icon * 0.04)}"/>
    <circle cx="${icon * 0.32}" cy="${icon * 0.4}" r="${icon * 0.06}" fill="#9ca3af"/>
    <path d="M ${icon * 0.1} ${icon * 0.7} L ${icon * 0.4} ${icon * 0.45} L ${icon * 0.6} ${icon * 0.6} L ${icon * 0.9} ${icon * 0.32}" fill="none" stroke="#9ca3af" stroke-width="${Math.max(1, icon * 0.04)}" stroke-linecap="round" stroke-linejoin="round"/>
    <line x1="${icon * 0.1}" y1="${icon * 0.85}" x2="${icon * 0.9}" y2="${icon * 0.15}" stroke="#9ca3af" stroke-width="${Math.max(1, icon * 0.045)}" stroke-linecap="round"/>
  </g>
</svg>`;
}

export function noPreviewEtag(size: number): string {
  // Stable per size; never invalidates.
  return `"no-preview-v1-${size}"`;
}

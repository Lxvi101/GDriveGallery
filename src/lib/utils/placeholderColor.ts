/**
 * Deterministic placeholder gradient from a file id.
 *
 * Hue is derived from the id (so the same file always gets the same tint),
 * while saturation and lightness are pulled from CSS custom properties
 * (`--tile-saturation`, `--tile-lightness-1`, `--tile-lightness-2`) so the
 * gradient automatically adapts to the active theme.
 */
export function placeholderColor(id: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i++) {
    h = (h * 31 + id.charCodeAt(i)) | 0;
  }
  const hue1 = Math.abs(h) % 360;
  const hue2 = (hue1 + 24) % 360;
  return (
    `linear-gradient(135deg, ` +
    `hsl(${hue1} var(--tile-saturation) var(--tile-lightness-1)) 0%, ` +
    `hsl(${hue2} var(--tile-saturation) var(--tile-lightness-2)) 100%)`
  );
}

export type MenuBox = { top: number; left: number; width: number; maxHeight: number };

/** Place a fixed menu under the trigger, or above it when the space below is smaller. */
export function menuPlacement(
  rect: { top: number; bottom: number; left: number; width: number },
  viewport: { width: number; height: number },
  preferred = 280,
  floor?: number,
): MenuBox {
  const gap = 6;
  const margin = 12;
  const width = Math.min(Math.max(rect.width, 180), Math.max(180, viewport.width - margin * 2));
  const left = Math.min(Math.max(rect.left, margin), Math.max(margin, viewport.width - width - margin));
  const limit = floor == null ? viewport.height : Math.min(viewport.height, floor);
  const below = limit - rect.bottom - gap - margin;
  const above = rect.top - gap - margin;
  const openBelow = below >= 160 || below >= above;
  const room = Math.max(0, openBelow ? below : above);
  const maxHeight = Math.min(preferred, Math.max(96, room));
  const top = openBelow
    ? rect.bottom + gap
    : Math.max(margin, rect.top - gap - maxHeight);
  return { top, left, width, maxHeight };
}

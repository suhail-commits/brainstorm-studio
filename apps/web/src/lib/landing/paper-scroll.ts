type CardBounds = { top: number; right: number; bottom: number; left: number; width: number; height: number };

const clamp = (value: number) => Math.min(1, Math.max(0, value));

/** Flat in the reading area; folded at either viewport edge, in either direction. */
export function paperScrollFold(bounds: CardBounds, viewportWidth: number, viewportHeight: number): number {
  if (viewportWidth <= 0 || viewportHeight <= 0 || bounds.width <= 0 || bounds.height <= 0) return 0;
  const verticalDistance = Math.min(viewportHeight * 0.5, bounds.height + viewportHeight * 0.25);
  const horizontalDistance = Math.min(bounds.width * 0.95, viewportWidth * 0.4);
  const reveal = clamp(Math.min(
    (viewportHeight - bounds.top) / verticalDistance,
    bounds.bottom / verticalDistance,
    (viewportWidth - bounds.left) / horizontalDistance,
    bounds.right / horizontalDistance,
  ));
  const eased = reveal * reveal * (3 - 2 * reveal);
  return Math.round(0.9 * (1 - eased) * 1000) / 1000;
}

export const CHAT_CARD_RIGHT = 24;
export const CHAT_CARD_GAP = 24;
export const CHAT_CARD_MIN = 340;
export const CHAT_CARD_MAX = 650;
const MIN_MAP_WIDTH = 400;

/** Keep earlier layout positions available while the new cluster layout starts clean. */
export const MAP_POSITION_PREFIX = "clusters:";
export const LEGACY_MAP_POSITION_PREFIX = "grouped:";
export const mapPositionId = (cardId: string) => `${MAP_POSITION_PREFIX}${cardId}`;
export function mapConnectionActive(cardId: string, parentId: string, activeId: string | null) {
  return activeId !== null && (cardId === activeId || parentId === activeId);
}

/** Capturing on the button preserves its native click; the outer div does not. */
export function captureMapPointer(target: Element, current: Element, onCard: boolean, pointerId: number) {
  const captureTarget = onCard ? target.closest("button") ?? current : current;
  captureTarget.setPointerCapture(pointerId);
}

export function centerMapCamera(point: { x: number; y: number }, viewport: { width: number; height: number }, rightInset = 0) {
  const visibleWidth = Math.max(1, viewport.width - Math.max(0, rightInset));
  return { x: visibleWidth / 2 - point.x, y: viewport.height / 2 - point.y, zoom: 1 };
}

/** Preserve the user's chosen zoom and pan when the available canvas changes size. */
export function resizeMapCamera(camera: { x: number; y: number; zoom: number }, previous: { width: number; height: number }, next: { width: number; height: number }) {
  return { ...camera, x: camera.x + (next.width - previous.width) / 2, y: camera.y + (next.height - previous.height) / 2 };
}

/** Leave room for the map even when the user resizes the card on a small desktop. */
export function clampChatWidth(requested: number, workspaceWidth: number) {
  const maximum = Math.max(CHAT_CARD_MIN, Math.min(CHAT_CARD_MAX,
    workspaceWidth - MIN_MAP_WIDTH - CHAT_CARD_RIGHT - CHAT_CARD_GAP));
  return Math.max(CHAT_CARD_MIN, Math.min(maximum, requested));
}

/** Fit into the uncovered part of a full-width canvas, not behind the chat card. */
export function fitMapCamera(points: readonly { x: number; y: number }[], viewport: { width: number; height: number }, rightInset = 0) {
  const width = Math.max(1, viewport.width - Math.max(0, rightInset));
  if (!points.length) return { x: width / 2, y: viewport.height / 2, zoom: 1 };
  const left = Math.min(...points.map((point) => point.x - 142));
  const right = Math.max(...points.map((point) => point.x + 142));
  const top = Math.min(...points.map((point) => point.y - 120));
  const bottom = Math.max(...points.map((point) => point.y + 120));
  const zoom = Math.max(.1, Math.min(1, (width - 90) / (right - left), (viewport.height - 120) / (bottom - top)));
  return { zoom, x: width / 2 - (left + right) / 2 * zoom, y: viewport.height / 2 - (top + bottom) / 2 * zoom };
}

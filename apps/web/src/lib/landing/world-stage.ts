"use client";

/**
 * Where the one globe is, and who is currently driving it.
 *
 * The globe has to outlive a route change, which means it cannot live on the
 * page that starts the transition -- that page unmounts. So it lives in the
 * root layout, and the Reach section reaches up here to say what it should be
 * doing. This module is the wire between them.
 *
 * Two kinds of value, deliberately kept apart:
 *
 * `mode` is React state, and changes about three times in a visit. It decides
 * whether the globe is mounted at all, so it has to go through render.
 *
 * `node` is not. It is the layer's own element, handed out so the Reach
 * section's scrubbed timeline can write width and transform straight onto it.
 * Routing those through React would mean a re-render per frame for values that
 * never affect what is rendered, only how it looks.
 */

/**
 * `docked` -- the globe belongs to the Reach section and follows its scroll.
 * `bridge` -- the route is changing underneath it; the layer owns it now.
 * `idle`   -- not mounted. No WebGL context on any other route.
 */
export type WorldMode = "idle" | "docked" | "bridge";

let mode: WorldMode = "idle";
let owner = 0;
let visit = 0;
let returningHome = false;
const listeners = new Set<() => void>();

/** The layer's container. GSAP writes to this; React never reads it. */
export const worldNode: { current: HTMLDivElement | null } = { current: null };

/**
 * The paper backdrop, *behind* the globe.
 *
 * It hides the landing page in the corners the sphere does not reach, so the
 * last thing on screen before the route changes is a world on plain paper and
 * nothing else. It lives in the layer rather than in the section for one
 * reason: the section's stage is pinned, and a pin releases -- at which point
 * anything inside it stops covering the viewport and scrolls away, uncovering
 * the page underneath at precisely the wrong moment.
 */
export const veilNode: { current: HTMLDivElement | null } = { current: null };

/** COBE's sphere fills 80% of its square canvas; cover the corners too. */
export function coveringWorldSize(width: number, height: number): number {
  return Math.hypot(width, height) / 0.8 * 1.1;
}

/** Start navigation when the visible sphere covers every viewport corner. */
export function worldCoversViewport(
  frame: { width: number; x: number; y: number; visible: boolean },
  width: number,
  height: number,
): boolean {
  if (!frame.visible || width <= 0 || height <= 0) return false;
  const farthestCorner = Math.hypot(width / 2 + Math.abs(frame.x), height / 2 + Math.abs(frame.y));
  return frame.width * 0.8 / 2 >= farthestCorner;
}

/** Follow the section into view before its stage pins to the viewport. */
export function worldEntryPosition(top: number, height: number, viewportHeight: number) {
  return { y: Math.max(0, top), visible: top < viewportHeight && top + height > 0 };
}

/** Keep the page's animation separate from the layer that survives it. */
export function createWorldFrame(orb: HTMLDivElement, width: number, x: number) {
  const token = ++owner;
  const frame = { width, x, y: 0, paper: 0, visible: false };
  const ownsStage = () => token === owner && !returningHome && getWorldMode() === "docked";
  const paint = () => {
    // A late scroll update must not undo a handoff or a return-page reset.
    if (!ownsStage()) return;
    orb.style.width = `${frame.width}px`;
    orb.style.transform = `translate(-50%, -50%) translate(${frame.x}px, ${frame.y}px)`;
    orb.style.opacity = frame.visible ? "1" : "0";
    orb.style.visibility = frame.visible ? "visible" : "hidden";
    const paper = veilNode.current;
    if (paper) {
      paper.style.opacity = String(frame.paper);
      paper.style.visibility = frame.paper > 0 ? "visible" : "hidden";
    }
  };
  const beginHandoff = () => {
    if (!ownsStage()) return false;
    frame.paper = 1;
    paint();
    setWorldMode("bridge");
    return true;
  };
  const release = () => {
    if (token !== owner || getWorldMode() === "bridge") return;
    owner++;
    setWorldMode("idle");
    hideWorldLayer();
  };
  return { frame, paint, beginHandoff, release };
}

export function setWorldMode(next: WorldMode): void {
  if (mode === "bridge" && next === "docked") return;
  if (mode === next) return;
  mode = next;
  for (const listener of listeners) listener();
}

/** A return to the homepage must not inherit a pending workspace cover. */
export function resetWorldStage(): void {
  owner++;
  visit++;
  returningHome = true;
  const wasIdle = mode === "idle";
  setWorldMode("idle");
  if (wasIdle) for (const listener of listeners) listener();
  hideWorldLayer();
}

export function getWorldVisit(): number {
  return visit;
}

export function getWorldVisitOnServer(): number {
  return 0;
}

function hideWorldLayer(): void {
  for (const node of [worldNode.current, veilNode.current]) {
    if (!node) continue;
    for (const animation of node.getAnimations()) animation.cancel();
    node.style.opacity = "0";
    node.style.visibility = "hidden";
  }
}

export function isReturningHome(): boolean {
  return returningHome;
}

/** Only a new interaction from the hero unlocks automatic globe entry again. */
export function resumeWorldStage(): void {
  returningHome = false;
}

export function subscribeWorld(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getWorldMode(): WorldMode {
  return mode;
}

/** The server has no globe, and neither does the first client paint. */
export function getWorldModeOnServer(): WorldMode {
  return "idle";
}

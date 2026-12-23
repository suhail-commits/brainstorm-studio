"use client";

import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { Globe } from "@/components/magic/globe";
import {
  getWorldMode,
  getWorldModeOnServer,
  setWorldMode,
  subscribeWorld,
  veilNode,
  worldNode,
} from "@/lib/landing/world-stage";

/**
 * The globe, hoisted out of the page that used to own it.
 *
 * This sits in the root layout, which is the only place in the App Router that
 * survives a route change -- layouts persist, page segments do not. That is the
 * whole reason it exists: when the landing page hands over to `/workspace`, the
 * Reach section unmounts and takes its DOM with it, but this does not. The same
 * cobe context keeps rendering the same sphere at the same rotation, across the
 * navigation, so there is no moment where the world is gone.
 *
 * **The two boxes are always mounted; only the globe inside comes and goes.**
 * They used to mount with the mode, which meant the Reach section had to ask
 * for them and then wait for React to commit before it could build its
 * timeline. If that wait ever came back empty the timeline was never built at
 * all -- no ScrollTrigger, no pin -- and a 400svh section with nothing pinned
 * in it is three viewport-heights of blank page. Boxes that always exist remove
 * the race rather than making it less likely. Empty and transparent they cost
 * nothing; `mode` still gates the WebGL context, which is the part that is
 * actually expensive.
 *
 * **The cover comes down when the destination is confirmed, not when the
 * handover starts.** `usePathname` is the confirmation: it only changes once
 * the new route has rendered. A slow navigation keeps the globe visible and
 * offers a direct link instead of exposing the bottom of the homepage.
 */
export function WorldLayer() {
  const mode = useSyncExternalStore(subscribeWorld, getWorldMode, getWorldModeOnServer);
  const pathname = usePathname();
  const [slow, setSlow] = useState(false);

  const attachOrb = useCallback((el: HTMLDivElement | null) => {
    worldNode.current = el;
  }, []);
  const attachVeil = useCallback((el: HTMLDivElement | null) => {
    veilNode.current = el;
  }, []);

  // Hold the cover up the moment the handover starts, before the landing page
  // unmounts and its GSAP context reverts everything it touched.
  useEffect(() => {
    if (mode !== "bridge" || getWorldMode() !== "bridge") return;
    const paper = veilNode.current;
    if (paper) {
      paper.style.visibility = "visible";
      paper.style.opacity = "1";
    }
    const orb = worldNode.current;
    if (orb) {
      orb.style.visibility = "visible";
      orb.style.opacity = "1";
    }
  }, [mode]);

  useEffect(() => {
    setSlow(false);
    if (mode !== "bridge" || pathname === "/workspace") return;
    const timer = window.setTimeout(() => setSlow(true), 4000);
    return () => window.clearTimeout(timer);
  }, [mode, pathname]);

  useEffect(() => {
    if (mode !== "bridge" || pathname !== "/workspace") return;
    const paper = veilNode.current;
    const orb = worldNode.current;
    // Reveal the actual workspace immediately, with the globe still above it.
    // Native animations avoid a second library import during the handoff.
    const animations = [
      paper?.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: 160, easing: "ease-out", fill: "forwards",
      }),
      orb?.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: 200, easing: "ease-out", fill: "forwards",
      }),
    ].filter((animation): animation is Animation => Boolean(animation));
    let cancelled = false;
    void Promise.allSettled(animations.map((animation) => animation.finished)).then(() => {
      if (cancelled || getWorldMode() !== "bridge") return;
      if (paper) {
        paper.style.opacity = "0";
        paper.style.visibility = "hidden";
      }
      if (orb) {
        orb.style.opacity = "0";
        orb.style.visibility = "hidden";
      }
      setWorldMode("idle");
    });
    return () => {
      cancelled = true;
      for (const animation of animations) animation.cancel();
    };
  }, [mode, pathname]);

  return (
    <>
      {/* Behind the globe, so the landing page never shows past the sphere. */}
      <div
        ref={attachVeil}
        aria-hidden
        className="pointer-events-none fixed inset-0 z-30 bg-[var(--color-paper)]"
        style={{ opacity: 0, visibility: "hidden" }}
      />
      <div
        ref={attachOrb}
        aria-hidden
        className="pointer-events-none fixed top-1/2 left-1/2 z-40 aspect-square"
        style={{ width: 544, opacity: 0, willChange: "width, transform, opacity" }}
      >
        {mode !== "idle" ? <Globe paused={mode === "bridge"} /> : null}
      </div>
      {slow && mode === "bridge" && pathname !== "/workspace" ? (
        <a
          href="/workspace"
          className="fixed inset-x-0 bottom-10 z-50 text-center text-[15px] text-[var(--color-ink-soft)] underline underline-offset-4"
        >
          Open workspace
        </a>
      ) : null}
    </>
  );
}

"use client";

import Lenis from "lenis";
import { usePathname } from "next/navigation";
import { useLayoutEffect, useRef } from "react";
import { usePrefersReducedMotion } from "@/lib/landing/motion";
import { getWorldMode, isReturningHome, resetWorldStage, subscribeWorld } from "@/lib/landing/world-stage";
import { installLandingHistory } from "@/lib/landing/landing-history";

/**
 * Smooth scroll, and nothing else.
 *
 * Lenis owns exactly one job: turning wheel input into eased scroll position.
 * It is mounted once, and GSAP's ScrollTrigger is driven from its ticker so the
 * two share a single frame loop. Running both on their own rAF is the usual
 * cause of pinned sections drifting a pixel behind the content.
 *
 * Disabled entirely under reduced motion -- hijacking scroll is the first thing
 * that setting is asking you not to do.
 */
export function SmoothScroll({ children }: { children: React.ReactNode }) {
  const reduced = usePrefersReducedMotion();
  const pathname = usePathname();
  const previousPath = useRef(pathname);

  useLayoutEffect(() => installLandingHistory(window, () => previousPath.current), []);

  useLayoutEffect(() => {
    const returningHome = pathname === "/" && previousPath.current !== "/";
    previousPath.current = pathname;
    if (returningHome) {
      resetWorldStage();
      window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    }
    // The workspace has its own scrolling surfaces. Drop the homepage's
    // momentum and reset before it is revealed by the shared globe layer.
    if (pathname !== "/") {
      window.scrollTo({ top: 0, left: 0, behavior: "instant" });
      return;
    }
    if (reduced) return;

    const lenis = new Lenis({ lerp: 0.09, wheelMultiplier: 0.9 });
    let frame = 0;

    const raf = (time: number) => {
      lenis.raf(time);
      frame = requestAnimationFrame(raf);
    };
    frame = requestAnimationFrame(raf);

    const syncTransition = () => {
      if (getWorldMode() === "bridge") lenis.stop();
      else lenis.start();
    };
    const unsubscribe = subscribeWorld(syncTransition);
    syncTransition();

    // Let ScrollTrigger read Lenis's position rather than the browser's.
    let active = true;
    let removeRefresh: (() => void) | undefined;
    void import("gsap/ScrollTrigger").then(({ ScrollTrigger }) => {
      if (!active) return;
      const keepHero = () => {
        if (isReturningHome()) {
          window.history.scrollRestoration = "manual";
          lenis.scrollTo(0, { immediate: true, force: true });
        }
      };
      if (isReturningHome()) {
        ScrollTrigger.clearScrollMemory();
        keepHero();
      }
      ScrollTrigger.addEventListener("refresh", keepHero);
      removeRefresh = () => ScrollTrigger.removeEventListener("refresh", keepHero);
      lenis.on("scroll", ScrollTrigger.update);
    });

    return () => {
      active = false;
      removeRefresh?.();
      unsubscribe();
      cancelAnimationFrame(frame);
      lenis.destroy();
    };
  }, [reduced, pathname]);

  return <>{children}</>;
}

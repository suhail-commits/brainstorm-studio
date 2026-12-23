"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { Globe } from "@/components/magic/globe";
import { usePrefersReducedMotion } from "@/lib/landing/motion";
import { coveringWorldSize, createWorldFrame, getWorldVisit, getWorldVisitOnServer, setWorldMode, subscribeWorld, worldCoversViewport, worldEntryPosition, worldNode } from "@/lib/landing/world-stage";

/**
 * The last thing the landing page says, and the way out of it.
 *
 * The globe is Magic UI's, wrapping cobe. It replaced a hand-drawn SVG sphere
 * of latitude and longitude lines, which was the right instinct badly executed:
 * ellipses and arcs look like a *diagram* of a globe. cobe renders real
 * landmasses as dots, so at the grayscale-on-white settings it reads as something
 * printed on the page rather than drawn on it.
 *
 * It used to sit beside the copy as an illustration and stop there. Now it is
 * how the page finishes: scroll drives one value, and on that value the words
 * leave, the sphere moves to the middle of the frame and keeps growing until it
 * is wider than the viewport. A camera travelling into the world rather than an
 * object getting bigger next to some text.
 *
 * At the end of it the page hands over to `/workspace` on its own. The route
 * change is driven by the same scroll value as everything else -- no timer --
 * and it happens behind a sheet of paper that the last stretch of the timeline
 * fades up behind the globe. The workspace appears under the same globe, which
 * then fades away. The two pages stay entirely separate; only the
 * moment between them is dressed.
 *
 * `fired` and `armed` guard forward entry within this visit. The shared stage
 * also grants one handoff to its current owner, so stale page callbacks cannot
 * push again. Back resets that ownership and blocks automatic entry until a
 * fresh interaction at the hero; scroll restoration cannot replay the exit.
 *
 * **The sphere grows by width, not by transform.** Scaling the element would
 * have been cheaper and would have looked worse: cobe renders into a canvas, so
 * a scaled one is a 544px sphere stretched across two thousand pixels, at
 * exactly the moment it is meant to be most convincing. Growing the real width
 * makes the canvas re-render at the size it is displayed -- `globe.tsx` watches
 * its own box for that, quantised so it reallocates about thirty times over the
 * transition rather than every frame. The element is absolutely positioned, so
 * the width changes reflow nothing but itself.
 *
 * **One scrubbed value drives all of it**, which is why scrolling back up runs
 * the whole thing in reverse rather than replaying it forwards. There is no
 * separate exit animation to keep in step.
 *
 * Under reduced motion, and below `lg`, none of this runs: the section stays
 * the plain two-column composition it started as.
 */

/** Where the sphere sits before it takes over, as a share of the viewport. */
const RESTING = 0.4;
const RESTING_MAX = 544;

export function WorldImpact() {
  const section = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const copy = useRef<HTMLDivElement>(null);
  const ground = useRef<HTMLDivElement>(null);
  const reduced = usePrefersReducedMotion();
  const router = useRouter();
  const visit = useSyncExternalStore(subscribeWorld, getWorldVisit, getWorldVisitOnServer);

  /** Pushed once; and only after the section has been entered from above. */
  const fired = useRef(false);
  const armed = useRef(false);

  useEffect(() => {
    router.prefetch("/workspace");
    if (!section.current) return;
    let warmed = false;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      // Refresh a prefetch that may have aged while the visitor read the page,
      // and evaluate the workspace code before the globe covers the viewport.
      router.prefetch("/workspace");
      if (!warmed) {
        warmed = true;
        void import("../studio/workspace").catch(() => { warmed = false; });
      }
    }, { rootMargin: `${window.innerHeight}px 0px` });
    observer.observe(section.current);
    return () => observer.disconnect();
  }, [router]);

  useEffect(() => {
    if (reduced) return;
    const el = stage.current;
    if (!el) return;
    fired.current = false;
    armed.current = false;

    let media: { revert: () => void } | undefined;
    let cancelled = false;

    void (async () => {
      const [{ default: gsap }, { ScrollTrigger }] = await Promise.all([
        import("gsap"),
        import("gsap/ScrollTrigger"),
      ]);
      if (cancelled || !section.current) return;
      gsap.registerPlugin(ScrollTrigger);

      const mm = gsap.matchMedia();
      media = mm;

      mm.add("(min-width: 1024px)", () => {
        // Starting above the section also arms a single fast scroll that skips
        // straight past it. A restored position at the bottom stays unarmed.
        armed.current = (section.current?.getBoundingClientRect().top ?? -1) >= 0;
        setWorldMode("docked");
        /** The sphere at rest, and wide enough to swallow the frame. */
        const resting = () => Math.min(RESTING_MAX, window.innerWidth * RESTING);
        const covering = () => coveringWorldSize(window.innerWidth, window.innerHeight);
        /** Its offset from centre while the copy still has the left half. */
        const aside = () => window.innerWidth * 0.21;

        /*
         * No waiting. The layer's boxes are mounted for the life of the app, so
         * this is a plain read -- there is no window in which the timeline
         * fails to get built, which is what left the section unpinned and the
         * page blank.
         */
        const orb = worldNode.current;
        if (!orb) return;

        // Animate numbers, then paint the shared layer ourselves. GSAP's page
        // cleanup must never revert the persistent globe during navigation.
        const { frame, paint, beginHandoff, release } = createWorldFrame(orb, resting(), aside());
        let tl: gsap.core.Timeline | undefined;
        const syncEntry = () => {
          if (fired.current) return;
          const position = worldEntryPosition(el.getBoundingClientRect().top, el.offsetHeight, window.innerHeight);
          frame.y = position.y;
          // Fast scrolling must keep the sphere visible until its animation
          // catches up and the workspace takes ownership.
          frame.visible = position.visible || (tl?.scrollTrigger?.progress === 1 && armed.current);
          paint();
        };

        tl = gsap.timeline({
          defaults: { ease: "none" },
          scrollTrigger: {
            trigger: section.current,
            start: "top top",
            end: "bottom bottom",
            pin: el,
            scrub: 0.45,
            invalidateOnRefresh: true,
            onToggle: (self) => {
              // Not once the handover has started -- the layer owns it then.
              if (fired.current) return;
              // Leaving upward with the cover part-raised must not strand it.
              if (!self.isActive && self.progress === 0) frame.paper = 0;
              syncEntry();
            },
            // Scroll position only. The handover fires off the timeline's own
            // clock instead -- see below for why that distinction is the bug.
            onUpdate: (self) => {
              if (self.progress < 0.75) armed.current = true;
            },
          },
        });

        // 0.00-0.22 -- the section as it reads at rest.
        tl.fromTo(
          frame,
          { width: resting, x: aside },
          { width: resting, x: aside, duration: 0.22 },
          0,
        );

        // 0.22-0.45 -- the words leave and the sphere starts for the middle.
        tl.to(copy.current, { autoAlpha: 0, x: -70, duration: 0.16 }, 0.22);
        tl.to(ground.current, { autoAlpha: 0, duration: 0.1 }, 0.22);
        tl.to(frame, { x: 0, duration: 0.23 }, 0.22);

        // Reach full coverage before the handoff, including the canvas padding.
        tl.to(frame, { width: covering, duration: 0.6 }, 0.22);

        // Hide the homepage behind the globe before navigating. The globe
        // remains visible above this backdrop until the workspace is ready.
        tl.to(frame, { paper: 1, duration: 0.12 }, 0.7);
        tl.to({}, { duration: 0.06 }, 0.82);

        /*
         * The handover listens to the TIMELINE, not to ScrollTrigger.
         *
         * Scrub keeps moving after scrolling stops. Only the timeline's update
         * runs during that catch-up, so it must own the navigation threshold.
         */
        tl.eventCallback("onUpdate", () => {
          // Entry geometry updates on scroll/resize. Scrub catch-up only paints
          // numbers, avoiding repeated layout reads as the large canvas grows.
          if (!fired.current) paint();
          if (fired.current || !armed.current) return;
          if (tl?.scrollTrigger?.direction !== 1) return;
          if (!worldCoversViewport(frame, window.innerWidth, window.innerHeight)) return;

          // Stage ownership makes the handoff atomic across remounts/refreshes.
          if (!beginHandoff()) return;
          fired.current = true;
          // The layer owns the globe and the cover from here. Both live in the
          // layout, so they survive what happens on the next line.
          // Save the landing history entry at the top, behind the held cover.
          // Browser Back must not restore the automatic workspace exit again.
          window.scrollTo({ top: 0, left: 0, behavior: "instant" });
          router.push("/workspace", { scroll: false });
        });

        // Growth still starts at the top; entrance follows the stage from the
        // first visible portion, so the sphere arrives alongside its text.
        ScrollTrigger.create({
          trigger: section.current,
          start: "top bottom",
          end: "bottom top",
          onUpdate: syncEntry,
          onToggle: syncEntry,
          onRefresh: syncEntry,
        });
        syncEntry();

        return () => {
          // Only reclaim it if the handover never happened -- during a bridge
          // the layer owns it, and this section is about to stop existing.
          if (!fired.current) release();
        };
      });
    })();

    return () => {
      cancelled = true;
      media?.revert();
    };
  }, [reduced, router, visit]);

  return (
    <section
      ref={section}
      className={reduced ? "relative" : "relative lg:h-[400svh]"}
    >
      <div
        ref={stage}
        className="relative overflow-hidden py-32 lg:flex lg:h-svh lg:items-center lg:py-0"
      >
        <div
          ref={copy}
          className="relative mx-auto grid w-full max-w-[76rem] items-center gap-16 px-6 lg:grid-cols-[minmax(0,30rem)_minmax(0,1fr)] lg:px-10"
        >
          <div>
            <h2 className="text-display-2 mt-6 max-w-[13ch] text-balance">
              Let&rsquo;s explore your idea.
            </h2>
          </div>

          {/* Below lg the sphere lives here, in the flow, and never grows. */}
          <div className="relative aspect-square w-full max-w-[34rem] justify-self-center lg:hidden">
            <Globe />
            <div
              ref={ground}
              className="pointer-events-none absolute inset-x-[12%] bottom-[6%] h-px bg-gradient-to-r from-transparent via-[var(--color-sage-light)] to-transparent"
              aria-hidden
            />
          </div>
        </div>
      </div>
    </section>
  );
}

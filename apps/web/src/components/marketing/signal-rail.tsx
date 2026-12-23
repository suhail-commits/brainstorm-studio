"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePrefersReducedMotion } from "@/lib/landing/motion";
import { PaperCard } from "./paper-card";

const SIGNALS = [
  {
    title: "Competition",
    question: "What already exists?",
  },
  {
    title: "Customers",
    question: "What do people need?",
  },
  {
    title: "Money",
    question: "What does it cost?",
  },
  {
    title: "Practical needs",
    question: "What would it take?",
  },
];

/** Four research areas; overflowing desktop cards keep their scroll motion. */
export function SignalRail() {
  const section = useRef<HTMLElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const reduced = usePrefersReducedMotion();
  const [nearby, setNearby] = useState(false);
  const cardUpdates = useRef(new Set<() => void>());
  const updateCards = useCallback(() => cardUpdates.current.forEach((update) => update()), []);
  const subscribe = useCallback((update: () => void) => {
    cardUpdates.current.add(update);
    return () => { cardUpdates.current.delete(update); };
  }, []);

  useEffect(() => {
    if (!nearby || reduced) return;
    let frame = 0;
    const schedule = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        updateCards();
      });
    };
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    schedule();
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [nearby, reduced, updateCards]);

  useEffect(() => {
    if (reduced || !section.current || !window.IntersectionObserver) return;
    // Leave the hero's first paint alone; prepare paper only near this section.
    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) {
        setNearby(true);
        observer.disconnect();
      }
    }, { rootMargin: "500px 0px" });
    observer.observe(section.current);
    return () => observer.disconnect();
  }, [reduced]);

  useEffect(() => {
    if (reduced) return;

    let ctx: { revert: () => void } | undefined;
    let cancelled = false;

    void (async () => {
      const [{ default: gsap }, { ScrollTrigger }] = await Promise.all([
        import("gsap"),
        import("gsap/ScrollTrigger"),
      ]);
      if (cancelled || !section.current || !track.current) return;

      gsap.registerPlugin(ScrollTrigger);

      // Animate only overflowing cards. Let a fully visible row scroll normally.
      const mm = gsap.matchMedia(section.current as HTMLElement);
      ctx = mm;

      mm.add("(min-width: 1024px) and (prefers-reduced-motion: no-preference)", () => {
        const el = track.current as HTMLDivElement;

        // Layout geometry, so these stay right once the track is transformed.
        const startX = () => -el.offsetLeft;
        const endX = () => window.innerWidth - el.offsetLeft - el.offsetWidth;
        const travel = () => Math.max(0, el.offsetWidth - window.innerWidth);

        let animation: gsap.Context | undefined;
        let resizeFrame = 0;
        const rebuild = () => {
          animation?.revert();
          animation = undefined;
          if (travel() < 8) return;
          animation = gsap.context(() => {
            const timeline = gsap.timeline({
              defaults: { ease: "none", duration: 1 },
              onUpdate: updateCards,
              scrollTrigger: {
                trigger: section.current,
                start: "top top",
                end: () => `+=${Math.max(travel() * 1.6, window.innerHeight * 0.9)}`,
                pin: true,
                scrub: 0.45,
                invalidateOnRefresh: true,
              },
            });
            timeline.fromTo(el, { x: startX }, { x: endX }, 0);
            timeline.to(el.querySelectorAll(".signal-card"), { rotate: 2 }, 0);
          }, section.current as HTMLElement);
        };
        const resize = () => {
          cancelAnimationFrame(resizeFrame);
          resizeFrame = requestAnimationFrame(() => {
            rebuild();
            ScrollTrigger.refresh();
          });
        };
        const observer = new ResizeObserver(resize);
        observer.observe(el);
        window.addEventListener("resize", resize);
        rebuild();
        return () => {
          cancelAnimationFrame(resizeFrame);
          observer.disconnect();
          window.removeEventListener("resize", resize);
          animation?.revert();
        };
      });
    })();

    return () => {
      cancelled = true;
      ctx?.revert();
    };
  }, [reduced, updateCards]);

  return (
    <section id="method" ref={section} className="relative scroll-mt-24 overflow-hidden py-24">
      <div className="mx-auto max-w-[76rem] px-6 lg:px-10">
        <h2 className="text-display-2 mb-12 max-w-[18ch] text-balance">
          What we check
        </h2>
      </div>

      <div
        ref={track}
        className="flex flex-col gap-6 px-6 lg:mx-auto lg:w-max lg:flex-row lg:gap-8 lg:px-10"
      >
        {SIGNALS.map((signal, i) => (
          <PaperCard
            key={signal.question}
            title={signal.title}
            question={signal.question}
            index={i}
            enabled={nearby && !reduced}
            subscribe={subscribe}
          />
        ))}
      </div>
    </section>
  );
}

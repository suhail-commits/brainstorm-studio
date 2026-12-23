"use client";

import { useEffect, useRef } from "react";
import { usePrefersReducedMotion } from "../../lib/landing/motion";
import { processMotionRunning, processPointerResponse, processStoryFrame, PROCESS_STAGE_POSES, PROCESS_STEPS } from "../../lib/landing/process-story";
import { ProcessGraphic } from "./process-graphic";
import "./process-motion.css";
import { scrollStoryFrame } from "../../lib/landing/scroll-story";

const STATIC_PROGRESS = [.2, .68, 1] as const;

export function IdeaTimeline() {
  const section = useRef<HTMLElement>(null);
  const reduced = usePrefersReducedMotion();

  useEffect(() => {
    const root = section.current;
    if (!root || reduced) return;
    const host = root.querySelector<HTMLElement>(".process-scene-host");
    const scene = host?.querySelector<HTMLElement>(".process-motion-scene");
    if (!host || !scene) return;
    const words = Array.from(scene.querySelectorAll<HTMLElement>("[data-process-word]"));
    const letters = Array.from(scene.querySelectorAll<HTMLElement>("[data-process-letter]"));
    const labels = Array.from(scene.querySelectorAll<HTMLElement>("[data-process-label]"));
    const routes = Array.from(scene.querySelectorAll<SVGGElement>("[data-process-route]"));
    const results = Array.from(scene.querySelectorAll<HTMLElement>("[data-process-result]"));
    const core = scene.querySelector<HTMLElement>(".process-core");
    const field = scene.querySelector<HTMLElement>(".process-field");
    const captions = Array.from(root.querySelectorAll<HTMLElement>(".process-step"));
    const targets = Array.from(scene.querySelectorAll<HTMLElement>("[data-process-hover]"));
    const fine = window.matchMedia("(hover: hover) and (pointer: fine)");
    let cancelled = false, visible = !("IntersectionObserver" in window), pointerFrame = 0, previousStage = -1;
    let media: { revert: () => void } | undefined;

    const resetPointer = () => {
      cancelAnimationFrame(pointerFrame); pointerFrame = 0;
      targets.forEach((target) => { target.style.removeProperty("--process-px"); target.style.removeProperty("--process-py"); delete target.dataset.near; });
      routes.forEach((route) => { delete route.dataset.near; });
    };
    const updateRunning = () => {
      const running = processMotionRunning(visible, document.hidden, reduced) && root.dataset.animated === "true";
      root.dataset.running = String(running);
      if (!running) resetPointer();
    };
    const observer = "IntersectionObserver" in window ? new IntersectionObserver(([entry]) => {
      visible = Boolean(entry?.isIntersecting); updateRunning();
    }, { threshold: .02 }) : null;
    observer?.observe(root);
    document.addEventListener("visibilitychange", updateRunning);
    fine.addEventListener("change", resetPointer);

    const pointerMove = (event: PointerEvent) => {
      if (!fine.matches || root.dataset.running !== "true" || pointerFrame) return;
      const { clientX, clientY } = event;
      pointerFrame = requestAnimationFrame(() => {
        pointerFrame = 0;
        routes.forEach((route) => { delete route.dataset.near; });
        targets.forEach((target) => {
          const parent = target.closest<HTMLElement>(".process-core,.process-research-position,.process-result");
          const box = target.getBoundingClientRect();
          const pose = processPointerResponse(clientX - box.left - box.width / 2, clientY - box.top - box.height / 2);
          const near = Number(parent?.style.opacity ?? 0) > .5 && pose.strength > .08;
          target.style.setProperty("--process-px", near ? `${pose.x}px` : "0px");
          target.style.setProperty("--process-py", near ? `${pose.y}px` : "0px");
          target.dataset.near = String(near);
          const route = routes.find((route) => route.dataset.processRoute === target.dataset.processHover);
          if (route) route.dataset.near = String(near);
        });
      });
    };
    host.addEventListener("pointermove", pointerMove);
    host.addEventListener("pointerleave", resetPointer);

    const paint = (progress: number) => {
      const frame = processStoryFrame(progress);
      if (frame.stage !== previousStage) { previousStage = frame.stage; resetPointer(); }
      words.forEach((word, index) => { word.style.opacity = String(frame.sentence[index] ?? 0); });
      if (core) { core.style.opacity = String(frame.core.opacity); core.style.transform = `translate(-50%, -50%) scale(${frame.core.scale})`; }
      letters.forEach((letter, index) => {
        const pose = frame.letters[index]!;
        letter.style.transform = `translate(${pose.x}px, ${pose.y}px) rotate(${pose.rotation}deg)`;
      });
      labels.forEach((label, index) => {
        const pose = frame.routes[index]!;
        label.style.left = `${pose.x / 10}%`; label.style.top = `${pose.y / 6}%`; label.style.opacity = String(pose.opacity);
      });
      routes.forEach((route, index) => {
        const pose = frame.routes[index]!;
        route.style.opacity = String(pose.lineOpacity);
        route.querySelectorAll("path").forEach((path) => path.setAttribute("d", pose.path));
        const line = route.querySelector<SVGPathElement>(".process-route-line");
        if (line) line.style.strokeDashoffset = String(1 - pose.draw);
      });
      results.forEach((result, index) => {
        const pose = frame.results[index]!;
        result.style.opacity = String(pose.opacity); result.style.transform = `translate(-50%, -50%) translateY(${pose.y}px)`;
      });
      if (field) field.style.opacity = String(frame.field);
    };
    const restore = () => {
      delete root.dataset.animated; delete root.dataset.layout; delete root.dataset.running;
      host.hidden = true; resetPointer();
      captions.forEach((caption) => { caption.style.removeProperty("opacity"); caption.style.removeProperty("transform"); caption.removeAttribute("aria-current"); });
    };
    void (async () => {
      try {
        const [{ default: gsap }, { ScrollTrigger }] = await Promise.all([import("gsap"), import("gsap/ScrollTrigger"), document.fonts.ready]);
        if (cancelled) return;
        gsap.registerPlugin(ScrollTrigger);
        const mm = gsap.matchMedia(root); media = mm;
        mm.add("(min-width: 1024px) and (min-height: 650px) and (prefers-reduced-motion: no-preference)", () => {
          // Short/narrow screens retain all three readable static illustrations.
          root.dataset.animated = "true"; root.dataset.layout = "pinned";
          host.hidden = false; updateRunning();
          let activeStage = -1;
          const render = (scroll: number) => {
            const frame = scrollStoryFrame(scroll, PROCESS_STAGE_POSES);
            paint(frame.progress);
            const stage = Math.max(0, frame.stage - 1);
            if (activeStage === stage) return;
            activeStage = stage;
            captions.forEach((caption, index) => {
              if (index === stage) caption.setAttribute("aria-current", "step"); else caption.removeAttribute("aria-current");
            });
          };
          const trigger = ScrollTrigger.create({
            trigger: root, start: "top top",
            end: () => `+=${Math.max(1, root.offsetHeight - (root.querySelector<HTMLElement>(".process-stage")?.offsetHeight ?? 0))}`,
            invalidateOnRefresh: true,
            onUpdate: (self) => render(self.progress),
            onRefresh: (self) => render(self.progress),
          });
          render(trigger.progress);
          const refresh = requestAnimationFrame(() => ScrollTrigger.refresh());
          return () => { cancelAnimationFrame(refresh); trigger.kill(); restore(); };
        });
      } catch { media?.revert(); restore(); }
    })();
    return () => {
      cancelled = true; observer?.disconnect(); document.removeEventListener("visibilitychange", updateRunning);
      fine.removeEventListener("change", resetPointer); host.removeEventListener("pointermove", pointerMove); host.removeEventListener("pointerleave", resetPointer);
      media?.revert(); restore();
    };
  }, [reduced]);

  return <section id="how-it-works" ref={section} className="landing-process kinetic-process relative scroll-mt-24" aria-labelledby="process-heading">
    <div className="process-stage"><div className="process-content">
      <h2 id="process-heading" className="text-display-2">How it works</h2>
      <div className="process-scene-host" hidden><ProcessGraphic shared /></div>
      <ol className="process-steps">{PROCESS_STEPS.map((text, index) => <li key={text} className="process-step">
        <div className="process-static-visual"><ProcessGraphic progress={STATIC_PROGRESS[index]} /></div>
        <p><span className="process-step-number">0{index + 1}</span>{text}</p>
      </li>)}</ol>
    </div></div>
  </section>;
}

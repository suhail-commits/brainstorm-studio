"use client";

import createGlobe, { type Arc, type COBEOptions } from "cobe";
import { useMotionValue, useSpring } from "framer-motion";
import { useEffect, useRef } from "react";

/**
 * Adapted from Magic UI (https://magicui.design/docs/components/globe), which
 * wraps cobe (https://cobe.vercel.app).
 *
 * **Magic UI's source targets cobe 0.6.x and does not compile against 2.x.**
 * The v2 API dropped the `onRender` callback that the published component
 * drives rotation with; rotation now goes through the returned handle's
 * `update()`. So the wrapper below owns its own animation frame instead. This
 * is the library having moved, not a preference.
 *
 * The upgrade is worth it: `arcs` is new in v2, which means the "ideas travel
 * outward" story is drawn as real great-circle paths over real geography rather
 * than faked with SVG curves over an ellipse.
 *
 * Other deviations: `cn()` removed (no shadcn here), `motion/react` imported as
 * `framer-motion`, and every colour retuned to black and white. `dark: 0` is
 * cobe's own light mode, not a hack.
 */

const MOVEMENT_DAMPING = 1400;

/** Where the evidence comes from, and where it ends up. */
const ARCS: Arc[] = [
  { from: [37.7749, -122.4194], to: [51.5072, -0.1276] },
  { from: [51.5072, -0.1276], to: [1.3521, 103.8198] },
  { from: [-33.8688, 151.2093], to: [35.6762, 139.6503] },
  { from: [40.7128, -74.006], to: [-23.5505, -46.6333] },
  { from: [52.52, 13.405], to: [19.076, 72.8777] },
];

export const MONOCHROME_GLOBE: COBEOptions = {
  width: 800,
  height: 800,
  devicePixelRatio: 2,
  phi: 0,
  theta: 0.28,
  // cobe's light mode: land reads dark-on-light rather than lit-on-black.
  dark: 0,
  diffuse: 0.4,
  // Raised for the scroll transition: these dots are fixed at creation (cobe
  // cannot change mapSamples via update), and 16000 spread over a sphere the
  // width of the viewport thins the landmass out to nothing.
  mapSamples: 32000,
  // Low, so the landmass is texture in the paper rather than a graphic.
  mapBrightness: 1.15,
  mapBaseBrightness: 0.06,
  baseColor: [0.96, 0.96, 0.96],
  markerColor: [0.25, 0.25, 0.25],
  glowColor: [0.9, 0.9, 0.9],
  arcColor: [0.45, 0.45, 0.45],
  arcWidth: 0.35,
  arcHeight: 0.32,
  arcs: ARCS,
  markers: [
    { location: [14.5995, 120.9842], size: 0.03 },
    { location: [19.076, 72.8777], size: 0.06 },
    { location: [30.0444, 31.2357], size: 0.04 },
    { location: [39.9042, 116.4074], size: 0.06 },
    { location: [-23.5505, -46.6333], size: 0.06 },
    { location: [40.7128, -74.006], size: 0.07 },
    { location: [51.5072, -0.1276], size: 0.06 },
    { location: [37.7749, -122.4194], size: 0.06 },
    { location: [-33.8688, 151.2093], size: 0.05 },
    { location: [35.6762, 139.6503], size: 0.05 },
  ],
};

export function Globe({
  className = "",
  config = MONOCHROME_GLOBE,
  paused = false,
}: {
  className?: string;
  config?: COBEOptions;
  paused?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const phiRef = useRef(0);
  const widthRef = useRef(0);
  const pointerInteracting = useRef<number | null>(null);
  const pausedRef = useRef(paused);

  useEffect(() => { pausedRef.current = paused; }, [paused]);

  const r = useMotionValue(0);
  const rs = useSpring(r, { mass: 1, damping: 30, stiffness: 100 });

  const updatePointerInteraction = (value: number | null) => {
    pointerInteracting.current = value;
    if (canvasRef.current) {
      canvasRef.current.style.cursor = value !== null ? "grabbing" : "grab";
    }
  };

  const updateMovement = (clientX: number) => {
    if (pointerInteracting.current !== null) {
      const delta = clientX - pointerInteracting.current;
      r.set(r.get() + delta / MOVEMENT_DAMPING);
    }
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    /*
      * The element's own size drives the render size, not just window resizes.
      *
      * The globe grows to fill the viewport during the reach transition, and
      * that growth never fires a window resize -- so with only the old listener
      * cobe kept rendering at the element's *original* width and the browser
      * stretched a 544px sphere across 2000px. Softest exactly where it is
      * meant to be most convincing.
      *
      * Quantised to 32px because a changed width makes cobe reallocate its
      * render target: this reallocates about thirty times across the whole
      * transition instead of sixty times a second.
      */
    const measure = () => {
      const stepped = Math.round(canvas.offsetWidth / 32) * 32;
      if (stepped !== widthRef.current) widthRef.current = stepped;
    };
    const observer = new ResizeObserver(measure);
    observer.observe(canvas);
    measure();

    /*
      * Capped. At full screen `width * 2` asks for a render target over 4000px
      * square, which is a lot of WebGL for a background flourish; 2400 keeps a
      * viewport-wide sphere comfortably past 1:1 while small ones stay retina.
      */
    const renderSize = () => Math.min(widthRef.current * 2, 2400);

    const globe = createGlobe(canvas, {
      ...config,
      width: renderSize(),
      height: renderSize(),
    });

    // v2 has no onRender hook, so rotation is driven from here.
    let frame = 0;
    const spin = () => {
      // Keep the last rendered globe during navigation, leaving the GPU free
      // to draw the workspace behind the cover and its short fade.
      if (!pausedRef.current) {
        if (pointerInteracting.current === null) phiRef.current += 0.0026;
        globe.update({
          phi: phiRef.current + rs.get(),
          width: renderSize(),
          height: renderSize(),
        });
      }
      frame = requestAnimationFrame(spin);
    };
    frame = requestAnimationFrame(spin);

    const reveal = setTimeout(() => {
      canvas.style.opacity = "1";
    }, 0);

    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(reveal);
      globe.destroy();
      observer.disconnect();
    };
  }, [rs, config]);

  return (
    <div className={`absolute inset-0 mx-auto aspect-square w-full ${className}`}>
      <canvas
        ref={canvasRef}
        className="size-full opacity-0 transition-opacity duration-700"
        onPointerDown={(e) => updatePointerInteraction(e.clientX)}
        onPointerUp={() => updatePointerInteraction(null)}
        onPointerOut={() => updatePointerInteraction(null)}
        onMouseMove={(e) => updateMovement(e.clientX)}
        onTouchMove={(e) => e.touches[0] && updateMovement(e.touches[0].clientX)}
      />
    </div>
  );
}

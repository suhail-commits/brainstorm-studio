"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import { paperScrollFold } from "../../lib/landing/paper-scroll";

const PaperCrumple = dynamic(() => import("../react-bits/PaperCrumple"), {
  ssr: false,
});

type PaperFace = { src: string; width: number; height: number };
type Phase = "waiting" | "loading" | "ready" | "fallback";

/** Print the existing card into a local texture, using its loaded font and size. */
function printCard(card: HTMLElement): PaperFace | null {
  const width = card.offsetWidth;
  const height = card.offsetHeight;
  if (!width || !height) return null;
  const canvas = document.createElement("canvas");
  canvas.width = width * 2;
  canvas.height = height * 2;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.scale(2, 2);

  const surface = getComputedStyle(card);
  const left = parseFloat(surface.paddingLeft) + parseFloat(surface.borderLeftWidth);
  const right = parseFloat(surface.paddingRight) + parseFloat(surface.borderRightWidth);
  const top = parseFloat(surface.paddingTop) + parseFloat(surface.borderTopWidth);
  const bottom = parseFloat(surface.paddingBottom) + parseFloat(surface.borderBottomWidth);
  ctx.fillStyle = surface.backgroundColor;
  ctx.strokeStyle = surface.borderColor;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(0.5, 0.5, width - 1, height - 1, 4);
  ctx.fill();
  ctx.stroke();

  for (const [selector, alignBottom] of [["h3", false], ["p", true]] as const) {
    const text = card.querySelector<HTMLElement>(selector);
    if (!text) continue;
    const style = getComputedStyle(text);
    const lineHeight = parseFloat(style.lineHeight);
    ctx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    ctx.fillStyle = style.color;
    ctx.textBaseline = "alphabetic";
    ctx.letterSpacing = style.letterSpacing === "normal" ? "0px" : style.letterSpacing;

    const lines: string[] = [];
    let line = "";
    for (const word of (text.textContent ?? "").split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(next).width > width - left - right) {
        lines.push(line);
        line = word;
      } else {
        line = next;
      }
    }
    if (line) lines.push(line);
    const metrics = ctx.measureText("Mg");
    const ascent = metrics.fontBoundingBoxAscent ?? metrics.actualBoundingBoxAscent;
    const descent = metrics.fontBoundingBoxDescent ?? metrics.actualBoundingBoxDescent;
    const baseline = (lineHeight - ascent - descent) / 2 + ascent;
    const y = alignBottom ? height - bottom - lines.length * lineHeight : top;
    lines.forEach((value, index) => ctx.fillText(value, left, y + baseline + index * lineHeight));
  }

  return { src: canvas.toDataURL("image/png"), width, height };
}

/** Scroll reverses the reveal; the paper's own button handles hold and release. */
export function PaperCard({
  title,
  question,
  index,
  enabled,
  subscribe,
}: {
  title: string;
  question: string;
  index: number;
  enabled: boolean;
  subscribe: (update: () => void) => () => void;
}) {
  const card = useRef<HTMLElement>(null);
  const [face, setFace] = useState<PaperFace | null>(null);
  const [phase, setPhase] = useState<Phase>("waiting");
  const [scrollFold, setScrollFold] = useState(0.9);
  const ready = enabled && phase === "ready";
  const mounted = enabled && face && phase !== "waiting" && phase !== "fallback";
  const fallback = useCallback(() => setPhase("fallback"), []);
  const onReady = useCallback(() => {
    setPhase((current) => current === "loading" ? "ready" : current);
  }, []);

  useEffect(() => {
    if (!enabled) {
      setPhase("waiting");
      return;
    }
    if (!card.current) return;
    const element = card.current;
    let cancelled = false;
    setPhase("waiting");
    const update = () => setScrollFold(paperScrollFold(
      element.getBoundingClientRect(), window.innerWidth, window.innerHeight,
    ));
    update();
    const unsubscribe = subscribe(update);

    void document.fonts.ready.then(() => {
      if (cancelled) return;
      try {
        const image = printCard(element);
        if (!image) return;
        setFace(image);
        setPhase("loading");
      } catch {
        // The ordinary HTML card is already visible if printing is unavailable.
        fallback();
      }
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [enabled, fallback, subscribe]);

  // A resized card keeps its live layout rather than stretching an old texture.
  useEffect(() => {
    if (!mounted || !card.current) return;
    const element = card.current;
    const observer = new ResizeObserver(() => {
      if (Math.abs(element.offsetWidth - face.width) > 1 || Math.abs(element.offsetHeight - face.height) > 1) {
        fallback();
      }
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [mounted, face, fallback]);

  return (
    <article
      ref={card}
      data-unfolding={ready || undefined}
      style={{ transform: `rotate(${(index % 2 === 0 ? -1 : 1) * (0.5 + (index % 3) * 0.35)}deg)` }}
      className="signal-card paper relative min-h-52 p-8 lg:h-[18rem] lg:w-[22rem]"
    >
      <div className="signal-card-content flex min-h-[8.875rem] flex-col justify-between gap-8 lg:h-full">
        <h3 className="text-headline">{title}</h3>
        <p className="text-body-lg text-[var(--color-ink-soft)]">{question}</p>
      </div>
      {mounted && (
        <div
          inert={!ready}
          className="signal-card-animation absolute -inset-[25px]"
          data-visible={ready || undefined}
        >
          <PaperCrumple
            src={face.src}
            alt={`${title} card`}
            width={face.width}
            height={face.height}
            sceneHeight={face.height + 48}
            crumple={scrollFold}
            crumpleAmount={0.9}
            crumpleDuration={0.9}
            releaseDuration={0.6}
            detail={48}
            seed={index + 7}
            paperColor="#ffffff"
            paperTexture={0.025}
            creaseStrength={0}
            shadowOpacity={0.07}
            draggable={false}
            disabled={!ready || scrollFold > 0.03}
            onReady={onReady}
            onError={fallback}
          />
        </div>
      )}
    </article>
  );
}

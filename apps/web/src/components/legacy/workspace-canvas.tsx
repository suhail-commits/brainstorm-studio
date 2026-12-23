"use client";

import { useCallback, useRef, useState } from "react";
import type { TraceEvent, Validation } from "@brainstorm/shared";
import { SOURCE_LABEL, VERDICT_STYLE } from "@/lib/verdict";
import {
  CANVAS_SOURCES,
  readSources,
  readStages,
  ringPoints,
  type NodeState,
  type StageId,
} from "@/lib/workspace/pipeline-graph";

/**
 * The intelligence canvas.
 *
 * The idea sits at the centre and the five stages of the run orbit it. The ring
 * is ordered, clockwise from the top, because the pipeline is a sequence and a
 * ring that ignored that would be decoration wearing the clothes of structure.
 * Two stages carry children, and both are real parts of the engine rather than
 * shapes added for balance: `gather` has the three sources it queries, `judge`
 * has the four signals it scores. Nothing on this canvas exists unless the
 * engine emits it.
 *
 * That constraint is the whole design. A canvas of invented departments would
 * look the same and mean nothing, and this is a portfolio piece whose worst
 * outcome is a reader finding something on screen that is not true.
 *
 * Geometry is authored in a fixed -150..150 space and mapped to percentages, so
 * the whole thing scales with its container without a resize listener. Nodes are
 * HTML rather than SVG shapes: they hold real text, take focus, and can be
 * dragged.
 */

/** The coordinate space the layout is authored in. */
const SPAN = 300;
const STAGE_RADIUS = 94;
const SATELLITE_RADIUS = 130;

const pct = (v: number) => ((v + SPAN / 2) / SPAN) * 100;

const STAGE_POINTS = ringPoints(5, STAGE_RADIUS);

/** Where a ring node sits, so its children can fan out along the same radius. */
const angleOf = (i: number) => -Math.PI / 2 + (i * 2 * Math.PI) / 5;

function fan(parentIndex: number, count: number, spreadDeg: number) {
  const base = angleOf(parentIndex);
  const spread = (spreadDeg * Math.PI) / 180;
  return Array.from({ length: count }, (_, j) => {
    const angle = base + (j - (count - 1) / 2) * spread;
    return {
      x: SATELLITE_RADIUS * Math.cos(angle),
      y: SATELLITE_RADIUS * Math.sin(angle),
    };
  });
}

const GATHER_INDEX = 2;
const SOURCE_POINTS = fan(GATHER_INDEX, CANVAS_SOURCES.length, 27);

/**
 * Status colour. The four states of the brief, mapped to tokens the rest of the
 * site already uses. `waiting` deliberately covers a source with no key: the
 * confidence model leaves a skipped source out of the ones it counts as
 * attempted, so it costs the verdict nothing and must not be drawn as a fault.
 */
const TONE: Record<NodeState, { dot: string; text: string; edge: number }> = {
  waiting: { dot: "var(--color-ink-ghost)", text: "var(--color-ink-faint)", edge: 0.2 },
  running: { dot: "var(--color-findout)", text: "var(--color-ink)", edge: 0.55 },
  done: { dot: "var(--color-sage)", text: "var(--color-ink)", edge: 0.4 },
  degraded: { dot: "var(--color-dont)", text: "var(--color-ink-soft)", edge: 0.35 },
};

type Offsets = Record<string, { dx: number; dy: number }>;

/** Drag, recorded in the authored coordinate space so it survives a resize. */
function useDrag(offsets: Offsets, setOffsets: (next: Offsets) => void) {
  const from = useRef<{ id: string; x: number; y: number; scale: number } | null>(null);

  const down = useCallback(
    (id: string) => (e: React.PointerEvent<HTMLElement>) => {
      const box = e.currentTarget.closest("[data-canvas]")?.getBoundingClientRect();
      if (!box || box.width === 0) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      from.current = { id, x: e.clientX, y: e.clientY, scale: SPAN / box.width };
    },
    [],
  );

  const move = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      const grab = from.current;
      if (!grab) return;
      const base = offsets[grab.id] ?? { dx: 0, dy: 0 };
      setOffsets({
        ...offsets,
        [grab.id]: {
          dx: base.dx + (e.clientX - grab.x) * grab.scale,
          dy: base.dy + (e.clientY - grab.y) * grab.scale,
        },
      });
      from.current = { ...grab, x: e.clientX, y: e.clientY };
    },
    [offsets, setOffsets],
  );

  const up = useCallback(() => {
    from.current = null;
  }, []);

  return { down, move, up };
}

export function WorkspaceCanvas({
  events,
  validation,
  live,
  idea,
}: {
  events: TraceEvent[];
  validation: Validation | null;
  live: boolean;
  idea: string;
}) {
  const [offsets, setOffsets] = useState<Offsets>({});
  const [open, setOpen] = useState<StageId | null>(null);
  const drag = useDrag(offsets, setOffsets);

  const stages = readStages(events);
  const sources = readSources(events);

  const at = (id: string, p: { x: number; y: number }) => {
    const o = offsets[id] ?? { dx: 0, dy: 0 };
    return { x: p.x + o.dx, y: p.y + o.dy };
  };

  const verdict = validation ? VERDICT_STYLE[validation.verdict] : null;

  return (
    <div
      data-canvas
      className="canvas-grid relative aspect-square w-full max-w-[42rem] touch-none select-none"
      onPointerMove={drag.move}
      onPointerUp={drag.up}
      onPointerCancel={drag.up}
    >
      <svg
        viewBox={`${-SPAN / 2} ${-SPAN / 2} ${SPAN} ${SPAN}`}
        className="absolute inset-0 size-full overflow-visible"
        aria-hidden
      >
        {stages.map((stage, i) => {
          const p = at(stage.id, STAGE_POINTS[i]!);
          const running = stage.state === "running";
          return (
            <line
              key={stage.id}
              x1={0}
              y1={0}
              x2={p.x}
              y2={p.y}
              stroke="var(--color-sage)"
              strokeOpacity={TONE[stage.state].edge}
              strokeWidth={0.8}
              strokeDasharray={running ? "3 4" : undefined}
              className={running ? "animate-edge-flow" : undefined}
            />
          );
        })}

        {sources.map((source, j) => {
          const parent = at("gather", STAGE_POINTS[GATHER_INDEX]!);
          const p = at(source.id, SOURCE_POINTS[j]!);
          return (
            <line
              key={source.id}
              x1={parent.x}
              y1={parent.y}
              x2={p.x}
              y2={p.y}
              stroke="var(--color-sage)"
              strokeOpacity={TONE[source.state].edge}
              strokeWidth={0.6}
            />
          );
        })}

      </svg>

      <div
        className="absolute z-20 w-[min(13rem,38%)]"
        style={{ left: "50%", top: "50%", transform: "translate(-50%, -50%)" }}
      >
        {validation ? (
          <span
            aria-hidden
            className="animate-core-exhale absolute inset-0 rounded-[20px] border border-[var(--color-sage)]"
          />
        ) : null}
        <div className="glass relative rounded-[20px] px-5 py-4 shadow-[0_18px_44px_-28px_rgba(17,17,17,0.4)]">
          <p className="text-[13px] text-[var(--color-ink-faint)]">
            {validation ? "Verdict" : live ? "Investigating" : "Your idea"}
          </p>
          <p className="mt-1.5 text-[17px] leading-snug text-pretty">
            {idea || <span className="text-[var(--color-ink-ghost)]">Nothing yet</span>}
          </p>
          {verdict && validation ? (
            <>
              <p className={`mt-3 text-[22px] leading-none font-medium ${verdict.textClass}`}>
                {verdict.label}
              </p>
              <p className="mt-2 font-mono text-[12px] text-[var(--color-ink-faint)]">
                {validation.confidence.band} confidence &middot; rule {validation.firedRule}
              </p>
            </>
          ) : null}
        </div>
      </div>

      {stages.map((stage, i) => {
        const p = at(stage.id, STAGE_POINTS[i]!);
        const tone = TONE[stage.state];
        const expanded = open === stage.id;
        return (
          <div
            key={stage.id}
            className={`absolute ${expanded ? "z-30" : "z-10"} ${live && !expanded ? "animate-node-float" : ""}`}
            style={{
              left: `${pct(p.x)}%`,
              top: `${pct(p.y)}%`,
              transform: "translate(-50%, -50%)",
              animationDelay: `${i * 0.55}s`,
            }}
          >
            <button
              type="button"
              onPointerDown={drag.down(stage.id)}
              onClick={() => setOpen(expanded ? null : stage.id)}
              aria-expanded={expanded}
              className="glass block cursor-grab rounded-[16px] px-3.5 py-2.5 text-left shadow-[0_12px_30px_-22px_rgba(17,17,17,0.45)] transition-shadow hover:shadow-[0_16px_38px_-20px_rgba(17,17,17,0.5)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-sage)] active:cursor-grabbing"
              style={expanded ? { width: "15rem" } : undefined}
            >
              <span className="flex items-center gap-2">
                <span
                  className={`size-1.5 shrink-0 rounded-full ${stage.state === "running" ? "animate-pulse-dot" : ""}`}
                  style={{ background: tone.dot }}
                />
                <span
                  className="text-[13px] leading-tight font-medium whitespace-nowrap"
                  style={{ color: tone.text }}
                >
                  {stage.label}
                </span>
              </span>

              {stage.ms !== null ? (
                <span className="mt-1 block pl-3.5 font-mono text-[11px] text-[var(--color-ink-faint)]">
                  {(stage.ms / 1000).toFixed(1)}s
                </span>
              ) : null}

              {expanded ? (
                <span className="mt-2.5 block border-t border-[var(--color-rule)] pt-2.5">
                  <span className="block text-[12px] leading-relaxed text-[var(--color-ink-soft)]">
                    {stage.about}
                  </span>
                  {stage.lines.map((l, k) => (
                    <span
                      key={`${stage.id}-${k}`}
                      className="mt-1.5 block text-[12px] leading-snug text-[var(--color-ink-faint)]"
                    >
                      {l}
                    </span>
                  ))}
                </span>
              ) : null}
            </button>
          </div>
        );
      })}

      {sources.map((source, j) => {
        const p = at(source.id, SOURCE_POINTS[j]!);
        const tone = TONE[source.state];
        const reading =
          source.waves === 0 ? "–" : source.state === "waiting" ? "off" : String(source.items);
        return (
          <div
            key={source.id}
            className={`absolute z-10 ${live ? "animate-node-float" : ""}`}
            style={{
              left: `${pct(p.x)}%`,
              top: `${pct(p.y)}%`,
              transform: "translate(-50%, -50%)",
              animationDelay: `${1.2 + j * 0.4}s`,
            }}
          >
            <span
              onPointerDown={drag.down(source.id)}
              className="glass flex cursor-grab items-center gap-2 rounded-full py-1.5 pr-3 pl-2.5 shadow-[0_10px_24px_-20px_rgba(17,17,17,0.45)] active:cursor-grabbing"
            >
              <span
                className={`size-1 shrink-0 rounded-full ${source.state === "running" ? "animate-pulse-dot" : ""}`}
                style={{ background: tone.dot }}
              />
              <span className="text-[12px] whitespace-nowrap" style={{ color: tone.text }}>
                {SOURCE_LABEL[source.id] ?? source.id}
              </span>
              <span className="font-mono text-[11px] text-[var(--color-ink-faint)]">{reading}</span>
            </span>
          </div>
        );
      })}

    </div>
  );
}

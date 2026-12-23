import type { AdapterStatus, SourceId, TraceEvent } from "@brainstorm/shared";

/**
 * The trace stream, read as a graph rather than a log.
 *
 * The canvas draws the pipeline as a living system, so it needs to answer "what
 * is this stage doing right now" for five stages and three sources, at any
 * point in a run. That reading is pure, and it lives here rather than in the
 * component because it is the part that can silently lie: a source painted
 * green when it timed out, or a note filed under the wrong stage, is the
 * failure this project cares about most. Logic in a `.ts` file is logic the
 * suite can collect.
 */

export const STAGES = ["interview", "canonicalize", "gather", "extract", "judge"] as const;
export type StageId = (typeof STAGES)[number];

/** Named for what the reader sees, not for what the engine calls it. */
const STAGE_LABEL: Record<StageId, string> = {
  interview: "Sharpen the idea",
  canonicalize: "Recognise the market",
  gather: "Read what people wrote",
  extract: "Pull out the claims",
  judge: "Weigh the evidence",
};

/** What each stage is for, in one line, for the expanded node. */
const STAGE_NOTE: Record<StageId, string> = {
  interview: "Turns a sentence into a searchable problem and its keywords.",
  canonicalize: "Checks whether this market has been researched already.",
  gather: "Two waves: who already does this, then what is said about each.",
  extract: "Quotes are checked against their source, then kept or dropped.",
  judge: "Four signals, seven rules, no model in the call stack.",
};

/** The sources the canvas draws. Ordered as the engine tries them. */
export const CANVAS_SOURCES: readonly SourceId[] = ["hn", "github", "search"];

export type NodeState = "waiting" | "running" | "done" | "degraded";

export interface StageView {
  id: StageId;
  label: string;
  about: string;
  state: NodeState;
  /** How long it took, once it has finished. */
  ms: number | null;
  /** The notes and warnings that belong to this stage, in arrival order. */
  lines: string[];
}

export interface SourceView {
  id: SourceId;
  state: NodeState;
  /** Results returned, summed across both waves. */
  items: number;
  /** How many waves this source was asked for. */
  waves: number;
}

/** Worst status wins, matching the engine's own merge of the two waves. */
const RANK: Record<AdapterStatus, number> = { ok: 0, skipped: 1, timed_out: 2, failed: 3 };

const SOURCE_STATE: Record<AdapterStatus, NodeState> = {
  ok: "done",
  // Not configured. `computeConfidence` leaves a skipped source out of the ones
  // it counts as attempted, so it costs the verdict nothing and must not be
  // drawn as a fault.
  skipped: "waiting",
  timed_out: "degraded",
  failed: "degraded",
};

export function readStages(events: TraceEvent[]): StageView[] {
  const started = new Set<StageId>();
  const ended = new Map<StageId, number>();
  const broken = new Set<StageId>();
  const lines = new Map<StageId, string[]>();

  // A `note` carries no stage. The engine emits it while a stage is open, so
  // the open stage is the only honest place to file it -- and a note arriving
  // before any stage opens is dropped rather than guessed at.
  let open: StageId | null = null;

  const push = (stage: StageId, text: string) => {
    const list = lines.get(stage) ?? [];
    list.push(text);
    lines.set(stage, list);
  };

  for (const event of events) {
    switch (event.type) {
      case "stage_start":
        started.add(event.stage);
        open = event.stage;
        break;
      case "stage_end":
        ended.set(event.stage, event.ms);
        break;
      case "degraded":
        broken.add(event.stage);
        push(event.stage, event.reason);
        break;
      case "note":
        if (open) push(open, event.text);
        break;
      default:
        break;
    }
  }

  return STAGES.map((id) => ({
    id,
    label: STAGE_LABEL[id],
    about: STAGE_NOTE[id],
    state: broken.has(id)
      ? "degraded"
      : ended.has(id)
        ? "done"
        : started.has(id)
          ? "running"
          : "waiting",
    ms: ended.get(id) ?? null,
    lines: lines.get(id) ?? [],
  }));
}

export function readSources(events: TraceEvent[]): SourceView[] {
  const worst = new Map<SourceId, AdapterStatus>();
  const items = new Map<SourceId, number>();
  const waves = new Map<SourceId, number>();

  for (const event of events) {
    if (event.type !== "adapter_result") continue;
    const seen = worst.get(event.adapter);
    if (!seen || RANK[event.status] > RANK[seen]) worst.set(event.adapter, event.status);
    items.set(event.adapter, (items.get(event.adapter) ?? 0) + event.items);
    waves.set(event.adapter, (waves.get(event.adapter) ?? 0) + 1);
  }

  return CANVAS_SOURCES.map((id) => {
    const status = worst.get(id);
    return {
      id,
      state: status ? SOURCE_STATE[status] : "waiting",
      items: items.get(id) ?? 0,
      waves: waves.get(id) ?? 0,
    };
  });
}

/**
 * Evenly spaced points on a circle, first one at the top, running clockwise.
 *
 * Clockwise from the top so the ring reads as the order the run travels in. The
 * pipeline is a sequence, and a ring that ignored that would be decoration.
 */
export function ringPoints(count: number, radius: number): { x: number; y: number }[] {
  return Array.from({ length: count }, (_, i) => {
    const angle = -Math.PI / 2 + (i * 2 * Math.PI) / count;
    return { x: radius * Math.cos(angle), y: radius * Math.sin(angle) };
  });
}

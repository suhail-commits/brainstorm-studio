import type { TraceEvent } from "@brainstorm/shared";
import { describe, expect, it } from "vitest";
import { readSources, readStages, ringPoints, type StageId } from "./pipeline-graph";
import type { AdapterStatus, SourceId } from "@brainstorm/shared";

const AT = new Date("2026-09-28T10:00:00Z");

const start = (stage: StageId): TraceEvent => ({ type: "stage_start", stage, at: AT });
const end = (stage: StageId, ms: number): TraceEvent => ({ type: "stage_end", stage, ms, at: AT });
const note = (text: string): TraceEvent => ({ type: "note", text, at: AT });
const degraded = (stage: StageId, reason: string): TraceEvent => ({
  type: "degraded",
  stage,
  reason,
  at: AT,
});
const adapter = (
  adapterId: SourceId,
  status: AdapterStatus,
  wave: 1 | 2,
  items: number,
): TraceEvent => ({ type: "adapter_result", adapter: adapterId, status, wave, items, ms: 10, at: AT });

describe("readStages", () => {
  it("leaves a stage that has not begun waiting", () => {
    const stages = readStages([]);
    expect(stages).toHaveLength(5);
    expect(stages.every((s) => s.state === "waiting")).toBe(true);
  });

  it("marks a stage running once it starts and done once it ends", () => {
    const stages = readStages([start("interview")]);
    expect(stages[0]?.state).toBe("running");

    const finished = readStages([start("interview"), end("interview", 1600)]);
    expect(finished[0]?.state).toBe("done");
    expect(finished[0]?.ms).toBe(1600);
  });

  it("keeps the stages in pipeline order regardless of arrival order", () => {
    const stages = readStages([start("judge"), start("interview")]);
    expect(stages.map((s) => s.id)).toEqual([
      "interview",
      "canonicalize",
      "gather",
      "extract",
      "judge",
    ]);
  });

  /**
   * A `note` carries no stage of its own -- the engine emits it mid-stage and
   * the reader is expected to know where they are. Attributing it to whichever
   * stage is currently open is the only reading available, and getting it wrong
   * would file "6 competitors found" under the wrong heading.
   */
  it("files a note under the stage that is currently open", () => {
    const stages = readStages([
      start("gather"),
      note("6 competitors found"),
      end("gather", 4800),
      start("extract"),
      note("0 complaints, 0 praise, 2 shutdowns"),
    ]);
    expect(stages[2]?.lines).toEqual(["6 competitors found"]);
    expect(stages[3]?.lines).toEqual(["0 complaints, 0 praise, 2 shutdowns"]);
  });

  it("drops a note that arrives before any stage opens rather than guessing", () => {
    const stages = readStages([note("orphan")]);
    expect(stages.flatMap((s) => s.lines)).toEqual([]);
  });

  /** A degraded stage is not a finished one, however tidily it ended. */
  it("shows a degraded stage as degraded even after it ends", () => {
    const stages = readStages([
      start("extract"),
      degraded("extract", "HTTP 429"),
      end("extract", 500),
    ]);
    expect(stages[3]?.state).toBe("degraded");
    expect(stages[3]?.lines).toContain("HTTP 429");
  });
});

describe("readSources", () => {
  it("reports a source nobody tried as waiting, with nothing found", () => {
    const [hn] = readSources([]);
    expect(hn?.state).toBe("waiting");
    expect(hn?.items).toBe(0);
  });

  it("adds up what one source returned across both waves", () => {
    const sources = readSources([adapter("hn", "ok", 1, 49), adapter("hn", "ok", 2, 30)]);
    const hn = sources.find((s) => s.id === "hn");
    expect(hn?.items).toBe(79);
    expect(hn?.state).toBe("done");
  });

  /**
   * An unconfigured source is skipped, and `computeConfidence` excludes skipped
   * sources from the ones it counts as attempted. Painting it red would claim a
   * penalty the rubric never applied.
   */
  it("treats a skipped source as waiting, not as a failure", () => {
    const sources = readSources([adapter("search", "skipped", 1, 0)]);
    expect(sources.find((s) => s.id === "search")?.state).toBe("waiting");
  });

  it("treats a timeout and a failure alike, as needing attention", () => {
    const timedOut = readSources([adapter("hn", "timed_out", 1, 0)]);
    const failed = readSources([adapter("github", "failed", 1, 0)]);
    expect(timedOut.find((s) => s.id === "hn")?.state).toBe("degraded");
    expect(failed.find((s) => s.id === "github")?.state).toBe("degraded");
  });

  /** Worst status wins: a source that broke in either wave did not fully return. */
  it("lets a failed wave outrank a successful one", () => {
    const sources = readSources([adapter("hn", "ok", 1, 49), adapter("hn", "failed", 2, 0)]);
    expect(sources.find((s) => s.id === "hn")?.state).toBe("degraded");
    expect(sources.find((s) => s.id === "hn")?.items).toBe(49);
  });
});

describe("ringPoints", () => {
  it("puts the first node at the top of the circle", () => {
    const [first] = ringPoints(5, 100);
    expect(first?.x).toBeCloseTo(0, 6);
    expect(first?.y).toBeCloseTo(-100, 6);
  });

  it("spaces the nodes evenly and keeps them all on the circle", () => {
    const points = ringPoints(5, 100);
    expect(points).toHaveLength(5);
    for (const p of points) expect(Math.hypot(p.x, p.y)).toBeCloseTo(100, 6);
  });

  it("runs clockwise, so the second node sits to the right of the first", () => {
    const points = ringPoints(5, 100);
    expect(points[1]!.x).toBeGreaterThan(0);
    expect(points[1]!.y).toBeLessThan(0);
  });
});

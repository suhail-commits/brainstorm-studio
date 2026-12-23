import type { IdeaSpec, MarketQuery, RawItem, TraceEvent } from "@brainstorm/shared";
import type { SourceAdapter } from "@brainstorm/sources";
import { describe, expect, it } from "vitest";
import { gatherBothWaves } from "./gather.js";

const NOW = new Date("2026-08-20T00:00:00Z");

const SPEC: IdeaSpec = {
  problem: "Dog owners cannot find a walker they trust",
  payer: "Dog owners",
  currentAlternative: "Asking a neighbour",
  costOfInaction: "The dog does not get walked",
  keywords: ["dog walking app"],
};

function adapter(reply: (query: MarketQuery) => RawItem[]): SourceAdapter {
  return {
    id: "github",
    feeds: ["competitors", "graveyard"],
    rateLimit: { minIntervalMs: 0, burst: 99 },
    enabled: () => true,
    async fetch(query) {
      return reply(query);
    },
  };
}

const item = (over: Partial<RawItem> & { text: string }): RawItem => ({
  source: "github",
  url: `https://github.com/x/${encodeURIComponent(over.text.slice(0, 12))}`,
  ...over,
});

async function gather(
  reply: (query: MarketQuery) => RawItem[],
  competitors: string[],
): Promise<{ items: RawItem[]; events: TraceEvent[] }> {
  const events: TraceEvent[] = [];
  const result = await gatherBothWaves(SPEC, [adapter(reply)], {
    fetch: async () => new Response("{}"),
    now: NOW,
    deadlineMs: 2_000,
    findCompetitors: async () => competitors,
    emit: (e) => events.push(e),
  });
  return { items: result.items, events };
}

describe("gatherBothWaves attribution", () => {
  /**
   * The bug this exists to prevent, found on a real run.
   *
   * Wave 2 asks every adapter about a competitor by name. GitHub is a code
   * search with no idea that "Wag" is a dog-walking company, so it returned
   * `wagon`, `wagi`, `wagtail` and `wagmi` -- archived repositories whose only
   * connection to the market is four letters. Extraction turned each one into
   * an obituary, and the product told the user their dog-walking app might
   * fail for the same reason a NASA Mars photo API shut down.
   *
   * A confident wrong answer with a working link is the worst thing this
   * product can produce. Worse than saying nothing.
   */
  it("does not match a competitor's name inside a longer word", async () => {
    const { items } = await gather(
      (q) =>
        q.competitor
          ? [
              item({ title: "wagtail-deprecated/wagtaildemo", text: "Old example site built with Wagtail." }),
              item({ title: "go-interpreter/wagon", text: "wagon, a WebAssembly-based Go interpreter." }),
            ]
          : [],
      ["Wag"],
    );
    expect(items).toEqual([]);
  });

  it("keeps a wave-2 item that really names the competitor", async () => {
    const { items } = await gather(
      (q) => (q.competitor ? [item({ text: "Wag charges walkers a 40% cut and support never replies." })] : []),
      ["Wag"],
    );
    expect(items).toHaveLength(1);
  });

  it("matches the name whatever its case", async () => {
    const { items } = await gather(
      (q) => (q.competitor ? [item({ text: "Nobody I know still uses WAG after the price rise." })] : []),
      ["Wag"],
    );
    expect(items).toHaveLength(1);
  });

  it("ignores punctuation in the competitor's name", async () => {
    const { items } = await gather(
      (q) => (q.competitor ? [item({ text: "Fetch was fine until they removed the free tier." })] : []),
      ["Fetch!"],
    );
    expect(items).toHaveLength(1);
  });

  it("finds the name in the title as well as the body", async () => {
    const { items } = await gather(
      (q) => (q.competitor ? [item({ title: "Rover raises prices", text: "Walkers are furious about the change." })] : []),
      ["Rover"],
    );
    expect(items).toHaveLength(1);
  });

  /** Wave 1 has no competitor to check against, so nothing may be dropped. */
  it("never filters wave-1 items", async () => {
    const { items } = await gather(
      (q) => (q.competitor ? [] : [item({ text: "A roundup of dog walking apps for 2026." })]),
      ["Wag"],
    );
    expect(items).toHaveLength(1);
  });

  /** Invariant 7: the system may be wrong, it may not be quietly wrong. */
  it("says in the trace how many items it dropped", async () => {
    const { events } = await gather(
      (q) => (q.competitor ? [item({ text: "Old example site built with Wagtail." })] : []),
      ["Wag"],
    );
    const notes = events.filter((e) => e.type === "note").map((e) => (e as { text: string }).text);
    expect(notes.some((t) => /1 result.*did not mention/i.test(t))).toBe(true);
  });
});

describe("gatherBothWaves degradation notices", () => {
  async function withAdapters(adapters: SourceAdapter[]): Promise<string[]> {
    const events: TraceEvent[] = [];
    await gatherBothWaves(SPEC, adapters, {
      fetch: async () => new Response("{}"),
      now: NOW,
      deadlineMs: 2_000,
      findCompetitors: async () => ["Rover"],
      emit: (e) => events.push(e),
    });
    return events
      .filter((e) => e.type === "degraded")
      .map((e) => (e as { reason: string }).reason);
  }

  const working = adapter(() => [item({ text: "Rover is fine." })]);

  /**
   * `computeConfidence` counts only adapters that were actually attempted, and
   * a skipped one is excluded from that denominator -- so an unconfigured
   * source costs a run nothing. Saying otherwise in the trace is the system
   * reporting a penalty it did not apply, which is the one thing invariant 7
   * forbids. Nothing was skipped until the keyed `search` adapter shipped, so
   * this line had never run before.
   */
  it("does not claim a skipped adapter cost confidence", async () => {
    const unconfigured: SourceAdapter = { ...working, id: "search", enabled: () => false };
    const reasons = await withAdapters([working, unconfigured]);
    expect(reasons.some((r) => r.includes("search"))).toBe(true);
    expect(reasons.join(" ")).not.toMatch(/confidence lowered/);
  });

  it("still says confidence was lowered when an adapter genuinely failed", async () => {
    const broken: SourceAdapter = {
      ...working,
      id: "hn",
      fetch: async () => {
        throw new Error("boom");
      },
    };
    const reasons = await withAdapters([working, broken]);
    expect(reasons.some((r) => /hn failed - confidence lowered/.test(r))).toBe(true);
  });
});

describe("gatherBothWaves wave-2 reporting", () => {
  async function waveTwoResults(
    reply: (query: MarketQuery) => RawItem[],
    competitors: string[],
  ): Promise<TraceEvent[]> {
    const events: TraceEvent[] = [];
    await gatherBothWaves(SPEC, [adapter(reply)], {
      fetch: async () => new Response("{}"),
      now: NOW,
      deadlineMs: 2_000,
      findCompetitors: async () => competitors,
      emit: (e) => events.push(e),
    });
    return events.filter((e) => e.type === "adapter_result" && e.wave === 2);
  }

  /**
   * Wave 1 reported each adapter and wave 2 reported nothing, so a source that
   * answered the market terms and then died on every competitor was still shown
   * as having returned. The canvas painted GitHub green while the stage beside
   * it read "github failed".
   */
  it("reports each source once for the whole of wave 2", async () => {
    const results = await waveTwoResults(
      (q) => (q.competitor ? [item({ text: "Rover is fine." })] : []),
      ["Rover", "Wag", "Barkly"],
    );
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ adapter: "github", wave: 2, status: "ok" });
  });

  /** Worst status wins, as it already does for the statuses the run returns. */
  it("lets one failed competitor query outrank the ones that worked", async () => {
    const results = await waveTwoResults((q) => {
      if (!q.competitor) return [];
      if (q.competitor === "Wag") throw new Error("boom");
      return [item({ text: "Rover is fine." })];
    }, ["Rover", "Wag"]);
    expect(results[0]).toMatchObject({ status: "failed", wave: 2 });
  });

  /**
   * What the adapter returned, not what survived attribution. The rows dropped
   * for naming the wrong product are already reported on their own line, and
   * folding them in here would understate what the source actually answered.
   */
  it("counts what the source returned, before attribution drops anything", async () => {
    const results = await waveTwoResults(
      (q) =>
        q.competitor
          ? [item({ text: "Rover is fine." }), item({ text: "Old site built with Wagtail." })]
          : [],
      ["Rover"],
    );
    expect(results[0]).toMatchObject({ items: 2 });
  });

  it("reports nothing for wave 2 when there was no wave 2 to run", async () => {
    expect(await waveTwoResults(() => [], [])).toEqual([]);
  });
});

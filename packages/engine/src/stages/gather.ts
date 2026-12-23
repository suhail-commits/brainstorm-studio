import type { AdapterStatus, IdeaSpec, RawItem, SourceId } from "@brainstorm/shared";
import { gather as runAdapters, type Fetcher, type SourceAdapter } from "@brainstorm/sources";
import type { Emit } from "../types.js";

export interface GatherResult {
  items: RawItem[];
  statuses: Partial<Record<SourceId, AdapterStatus>>;
  competitorNames: string[];
}

/** Worst status wins: a source that failed in either wave did not fully return. */
const RANK: Record<AdapterStatus, number> = { ok: 0, skipped: 1, timed_out: 2, failed: 3 };

function merge(
  a: Partial<Record<SourceId, AdapterStatus>>,
  b: Partial<Record<SourceId, AdapterStatus>>,
): Partial<Record<SourceId, AdapterStatus>> {
  const out = { ...a };
  for (const [id, status] of Object.entries(b) as [SourceId, AdapterStatus][]) {
    const existing = out[id];
    if (!existing || RANK[status] > RANK[existing]) out[id] = status;
  }
  return out;
}

const words = (text: string): string[] =>
  text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 1);

/**
 * Is this wave-2 result actually about the product it was fetched for?
 *
 * Wave 2 asks each adapter about a competitor by name and then attributes
 * everything that comes back to that competitor. That attribution is only as
 * good as the search behind it, and a relevance search has no idea it is being
 * asked about a company: GitHub answered "Wag", a dog-walking service, with
 * `wagon`, `wagi`, `wagtail` and `wagmi`. Every one of those is an archived
 * repository, so extraction read them as products that died in the dog-walking
 * market, and the run advised the user based on a NASA photo API shutting down.
 *
 * Matching whole words rather than substrings is the entire fix: `wagtail` is
 * not `Wag`. Punctuation in a brand is ignored, so `Fetch!` matches `Fetch`,
 * and a name with nothing checkable in it -- a single letter, say -- keeps the
 * item, because a check that cannot be performed must not destroy evidence.
 *
 * The cost is real: genuine evidence that never names the product is dropped
 * too, and gathers get thinner. A thin gather is `GO FIND OUT`, which is a
 * verdict this system is built to give. A confident answer citing the wrong
 * market is not.
 */
export function mentionsCompetitor(item: RawItem, competitor: string): boolean {
  const wanted = words(competitor);
  if (wanted.length === 0) return true;
  const found = new Set(words(`${item.title ?? ""} ${item.text}`));
  return wanted.every((w) => found.has(w));
}

/**
 * Stage 3 -- Gather, in two waves.
 *
 * Wave 1 asks the market terms and finds out who already does this. Wave 2 then
 * asks about each of those competitors *by name*.
 *
 * The second wave is not an optimisation. It is what makes the complaint ratio
 * mean anything: dividing grievances by everything a query happened to return
 * measures the query, whereas "of everything said about Calendly, what share is
 * a complaint" measures the market. Wave-2 queries are the competitor's own
 * name, so they are neutral by construction.
 *
 * The whole thing runs under one wall-clock deadline, split across the waves.
 * An adapter still working when it expires is recorded as `timed_out` and costs
 * confidence -- the 60-second serverless ceiling produces a weaker verdict, not
 * a failed one.
 */
export async function gatherBothWaves(
  spec: IdeaSpec,
  adapters: readonly SourceAdapter[],
  deps: {
    fetch: Fetcher;
    now: Date;
    deadlineMs: number;
    findCompetitors: (items: RawItem[]) => Promise<string[]>;
    emit: Emit;
    signal?: AbortSignal;
  },
): Promise<GatherResult> {
  const startedAt = Date.now();
  // Wave 1 discovers; wave 2 does the heavier per-competitor work, so it gets
  // the larger share of the budget.
  const wave1Budget = Math.max(1, Math.floor(deps.deadlineMs * 0.4));

  deps.emit({ type: "note", at: deps.now, text: "Wave 1 - finding who already does this" });

  const wave1 = await runAdapters(adapters, { keywords: spec.keywords }, {
    fetch: deps.fetch,
    now: deps.now,
    deadlineMs: wave1Budget,
    ...(deps.signal ? { signal: deps.signal } : {}),
  });

  for (const o of wave1.outcomes) {
    deps.emit({
      type: "adapter_result",
      at: new Date(),
      adapter: o.adapter,
      status: o.status,
      wave: 1,
      items: o.items.length,
      ms: o.ms,
    });
  }

  const competitorNames = await deps.findCompetitors(wave1.items);
  deps.emit({
    at: new Date(),
    type: "note",
    text:
      competitorNames.length > 0
        ? `${competitorNames.length} competitors found: ${competitorNames.slice(0, 4).join(", ")}`
        : "No existing products found for this",
  });

  const remaining = deps.deadlineMs - (Date.now() - startedAt);
  if (competitorNames.length === 0 || remaining <= 0) {
    return { items: wave1.items, statuses: wave1.statuses, competitorNames };
  }

  deps.emit({
    at: new Date(),
    type: "note",
    text: "Wave 2 - asking what people say about each of them",
  });

  // Every competitor gets an equal slice, so one slow name cannot starve the
  // rest and leave the ratio computed from a single product.
  const perCompetitor = Math.max(1, Math.floor(remaining / competitorNames.length));

  const waves = await Promise.all(
    competitorNames.map(async (competitor) => ({
      competitor,
      outcome: await runAdapters(adapters, { keywords: spec.keywords, competitor }, {
        fetch: deps.fetch,
        now: deps.now,
        deadlineMs: perCompetitor,
        ...(deps.signal ? { signal: deps.signal } : {}),
      }),
    })),
  );

  let statuses = wave1.statuses;
  const items = [...wave1.items];
  let misattributed = 0;

  /**
   * Wave 2 is reported once per source, not once per competitor query.
   *
   * `adapter_result` names the adapter and the wave but not the competitor, so
   * one event per query would be six indistinguishable rows saying "github,
   * wave 2" with no way to tell them apart. Rolled up, the three events answer
   * the question the trace is actually asked: did this source survive wave 2.
   *
   * Emitting nothing at all was the bug. A source that answered the market
   * terms and then died on every competitor still showed as having returned.
   */
  const rolled = new Map<SourceId, { status: AdapterStatus; items: number; ms: number }>();

  for (const { competitor, outcome } of waves) {
    for (const found of outcome.items) {
      if (mentionsCompetitor(found, competitor)) items.push(found);
      else misattributed++;
    }
    statuses = merge(statuses, outcome.statuses);

    for (const o of outcome.outcomes) {
      const seen = rolled.get(o.adapter);
      rolled.set(o.adapter, {
        // Worst status wins, as it does for the statuses the run returns.
        status: !seen || RANK[o.status] > RANK[seen.status] ? o.status : seen.status,
        // What the source returned, before attribution drops anything. The rows
        // dropped for naming the wrong product get their own line below.
        items: (seen?.items ?? 0) + o.items.length,
        ms: (seen?.ms ?? 0) + o.ms,
      });
    }
  }

  for (const [id, roll] of rolled) {
    deps.emit({
      type: "adapter_result",
      at: new Date(),
      adapter: id,
      status: roll.status,
      wave: 2,
      items: roll.items,
      ms: roll.ms,
    });
  }

  // Invariant 7. Dropping results silently would leave a thin gather looking
  // like a quiet market, which is the failure this whole guard exists to stop.
  if (misattributed > 0) {
    deps.emit({
      at: new Date(),
      type: "note",
      text: `${misattributed} result${misattributed === 1 ? "" : "s"} ignored - did not mention the product they were fetched for`,
    });
  }

  for (const [id, status] of Object.entries(statuses) as [SourceId, AdapterStatus][]) {
    if (status === "ok") continue;
    // A skipped adapter is not a degraded one. `computeConfidence` counts only
    // adapters it actually attempted, and a source with no key is excluded from
    // that denominator -- so claiming it cost confidence would report a penalty
    // the rubric never applied.
    const reason =
      status === "skipped"
        ? `${id} not configured - skipped, no effect on confidence`
        : `${id} ${status.replace("_", " ")} - confidence lowered`;
    deps.emit({ at: new Date(), type: "degraded", stage: "gather", reason });
  }

  return { items, statuses, competitorNames };
}

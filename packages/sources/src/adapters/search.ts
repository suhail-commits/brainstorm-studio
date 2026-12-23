import type { RawItem } from "@brainstorm/shared";
import type { AdapterContext, SourceAdapter } from "../types.js";
// Brave escapes entities and wraps matched terms in <strong>, exactly as
// Algolia does. Same problem, same solution, already tested.
import { toPlainText } from "./hn.js";

const ENDPOINT = "https://api.search.brave.com/res/v1/web/search";
/** Brave caps a page at 20. */
const COUNT = 20;

interface WebResult {
  title?: string | null;
  url?: string | null;
  description?: string | null;
  /** ISO date, present on results Brave could date. */
  page_age?: string | null;
  profile?: { name?: string | null } | null;
  meta_url?: { hostname?: string | null } | null;
}

interface BraveResponse {
  web?: { results?: WebResult[] } | null;
}

/**
 * The open web, via the Brave Search API.
 *
 * The first adapter that is not a developer venue, and that is the whole point.
 * HN and GitHub between them know every product a programmer has discussed, and
 * nothing else: an idea like "an app for dog walkers" finds no competitors
 * there because Rover and Wag have no repository and no Show HN. Wave 1 comes
 * back empty, so wave 2 has no names to ask about, so the run reaches the rubric
 * with nothing and is honestly told to go find out. This adapter is what breaks
 * that loop.
 *
 * It feeds discovery, not grievance. A search snippet is a machine's summary of
 * a page, so it names who exists and turns up shutdown post-mortems, but it is
 * not someone telling you why a product annoyed them. `SOURCE_WEIGHT.search` is
 * 0.5 against HN's 0.7 and the app store's 1.0, which is the rubric already
 * saying so.
 *
 * **Disabled until a key is present.** Unlike HN and GitHub this needs one, and
 * an adapter without its key reports `skipped` -- which `computeConfidence`
 * excludes from the adapters it counts as attempted. So shipping this costs a
 * run without a key precisely nothing, where reporting a failure would cost
 * coverage and quietly lower every verdict on the site.
 */
export const search: SourceAdapter = {
  id: "search",
  feeds: ["competitors", "graveyard"],
  // Deliberately conservative. The free allowance is small enough that being
  // rate-limited costs more than the second this spends waiting.
  rateLimit: { minIntervalMs: 1_100, burst: 1 },

  enabled: () => Boolean(process.env.BRAVE_API_KEY),

  async fetch(query, ctx: AdapterContext): Promise<RawItem[]> {
    const key = process.env.BRAVE_API_KEY;
    if (!key) throw new Error("search: BRAVE_API_KEY is not set");

    // The FIRST keyword only, never every keyword concatenated. These are
    // relevance searches: more terms narrows the match rather than widening
    // it, and a six-term query reliably returns nothing at all.
    const term = query.competitor ?? query.keywords[0] ?? "";
    if (term.length === 0) return [];
    const url = `${ENDPOINT}?q=${encodeURIComponent(term)}&count=${COUNT}`;

    const res = await ctx.fetch(url, {
      signal: ctx.signal,
      headers: {
        Accept: "application/json",
        "X-Subscription-Token": key,
      },
    });
    if (!res.ok) throw new Error(`search: HTTP ${res.status}`);

    const body = (await res.json()) as BraveResponse;
    const results = body.web?.results ?? [];

    return results.flatMap((result): RawItem[] => {
      if (!result.url) return [];
      const text = toPlainText(result.description ?? "");
      if (text.length === 0) return [];

      const item: RawItem = {
        source: "search",
        url: result.url,
        text,
      };

      if (result.title) item.title = toPlainText(result.title);
      // Who published it. The site is the nearest thing a search result has to
      // the username HN gives us and the owner GitHub gives us.
      const author = result.profile?.name ?? result.meta_url?.hostname;
      if (author) item.author = author;
      if (result.page_age) item.postedAt = new Date(result.page_age);
      if (query.competitor) item.competitorId = query.competitor;

      return [item];
    });
  },
};

export { gather, v1Adapters, type GatherOptions } from "./registry.js";
export { RateLimiter } from "./rate-limit.js";
export { PublicResearchSources, researchCountry } from "./public-research.js";
export { cached, cacheKey, DiskCache, MemoryCache, type ResponseCache } from "./cache.js";
export { hn, toPlainText } from "./adapters/hn.js";
export { github } from "./adapters/github.js";
export { search } from "./adapters/search.js";
export { TavilyResearch, ResearchLimit, ResearchSourceError, abortable, type ResearchProvider, type ResearchSession, type ResearchAccounting, type ResearchSearchOptions } from "./tavily.js";
export type {
  AdapterContext,
  AdapterOutcome,
  Feed,
  Fetcher,
  GatherOutcome,
  RateLimitPolicy,
  SourceAdapter,
} from "./types.js";

import { github } from "./adapters/github.js";
import { hn } from "./adapters/hn.js";
import { search } from "./adapters/search.js";
import type { SourceAdapter } from "./types.js";

/**
 * Every adapter the engine may try, in the order it should try them.
 *
 * `hn` and `github` are keyless and always run. `search` needs a key and
 * reports `skipped` without one, which the confidence model excludes from the
 * adapters it counts as attempted -- so listing it here changes nothing for a
 * deployment that has not configured it.
 */
export const ADAPTERS: readonly SourceAdapter[] = [hn, github, search];

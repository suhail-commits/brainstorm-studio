import type { RawItem, ResearchStopReason } from "@brainstorm/shared";

export class ResearchLimit extends Error {
  constructor(readonly reason: ResearchStopReason) { super(reason); }
}

export class ResearchSourceError extends Error {
  constructor(readonly operation: string, readonly status?: number) {
    super(`Tavily ${operation}: ${status ? `HTTP ${status}` : "request failed or timed out"}`);
  }
}

export interface ResearchSearchOptions {
  depth?: "basic" | "advanced";
  domains?: string[];
  topic?: "general" | "news";
}
export interface ResearchSession {
  readonly creditsReserved: number;
  readonly creditLimit: number;
  search(query: string, signal: AbortSignal, options?: ResearchSearchOptions): Promise<RawItem[]>;
  extract(urls: string[], signal: AbortSignal, query?: string): Promise<RawItem[]>;
}
export interface ResearchProvider { session(): ResearchSession }
/** Optional durable accounting supplied by the web worker. No database dependency here. */
export interface ResearchAccounting {
  reserve(cost: number, signal: AbortSignal): Promise<string>;
  refund(reservation: string, credits: number): Promise<void>;
}

/** A shared process ledger also protects concurrent runs against lagging usage responses. */
interface Ledger {
  tail: Promise<void>; floor: number; keyFloor: number; month: string;
  planLimit: number; keyLimit: number | null; checkedAt: number; cooldownUntil: number;
}
const ledgers = new Map<string, Ledger>();
type Payload = Record<string, unknown>;
const object = (v: unknown): Payload => v && typeof v === "object" && !Array.isArray(v) ? v as Payload : {};
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;
const publicUrl = (value: unknown): value is string => {
  if (typeof value !== "string") return false;
  try { return ["http:", "https:"].includes(new URL(value).protocol); } catch { return false; }
};

/** Bounded even when an injected transport ignores AbortSignal. */
export async function abortable<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) throw signal.reason ?? new Error("aborted");
  let onAbort: () => void = () => {};
  try {
    return await Promise.race([work, new Promise<never>((_, reject) => {
      onAbort = () => reject(signal.reason ?? new Error("aborted"));
      signal.addEventListener("abort", onAbort, { once: true });
    })]);
  } finally { signal.removeEventListener("abort", onAbort); }
}

/** Native REST: no CLI process, no URL-only response cache, no automatic retries. */
export class TavilyResearch implements ResearchProvider {
  constructor(private readonly key: string, private readonly http: typeof fetch = fetch,
    private readonly limit = 20, private readonly clock: () => number = Date.now,
    private readonly accounting?: ResearchAccounting) {}

  session(): ResearchSession {
    let spent = 0;
    const creditLimit = Number.isFinite(this.limit) ? Math.min(100, Math.max(0, Math.floor(this.limit))) : 20;
    const month = new Date(this.clock()).toISOString().slice(0, 7);
    let ledger = ledgers.get(this.key);
    if (!ledger) { ledger = { tail: Promise.resolve(), floor: 0, keyFloor: 0, month,
      planLimit: 0, keyLimit: null, checkedAt: -Infinity, cooldownUntil: 0 }; ledgers.set(this.key, ledger); }
    const shared = ledger;

    const request = async (path: string, body: Payload, cost: number, signal: AbortSignal): Promise<Payload> => {
      if (this.accounting) {
        signal.throwIfAborted();
        if (spent + cost > creditLimit) throw new ResearchLimit("credit_limit");
        const reservation = await this.accounting.reserve(cost, signal);
        spent += cost;
        const requestSignal = AbortSignal.any([signal, AbortSignal.timeout(20_000)]);
        const response = await abortable(this.http(`https://api.tavily.com/${path}`, {
          method: "POST", headers: { Authorization: `Bearer ${this.key}`, "Content-Type": "application/json" },
          body: JSON.stringify(body), signal: requestSignal,
        }), requestSignal);
        if (!response.ok) {
          if (response.status === 432) throw new ResearchLimit("monthly_limit");
          throw new ResearchSourceError(path, response.status);
        }
        const payload = object(await abortable(response.json(), requestSignal));
        const actual = object(payload.usage).credits;
        if (finite(actual) && actual <= cost) {
          await this.accounting.refund(reservation, cost - actual); spent -= cost - actual;
        }
        return payload;
      }
      const previous = shared.tail;
      let release: () => void = () => {};
      shared.tail = new Promise<void>((resolve) => { release = resolve; });
      // A cancelled waiter must keep its place until the preceding request releases.
      try {
        await abortable(previous, signal);
      } catch (error) { void previous.finally(release); throw error; }
      try {
        if (signal.aborted) throw signal.reason;
        if (spent + cost > creditLimit) throw new ResearchLimit("credit_limit");
        const requestSignal = AbortSignal.any([signal, AbortSignal.timeout(20_000)]);
        const headers = { Authorization: `Bearer ${this.key}`, "Content-Type": "application/json" };
        const currentMonth = new Date(this.clock()).toISOString().slice(0, 7);
        if (shared.month !== currentMonth) {
          shared.floor = 0; shared.keyFloor = 0; shared.checkedAt = -Infinity; shared.month = currentMonth;
        }
        if (this.clock() < shared.cooldownUntil) throw new ResearchSourceError("usage", 429);
        // /usage allows just ten calls per ten minutes. Cache the verified free
        // allowance for ten minutes, then check local reservations before EACH call.
        if (this.clock() - shared.checkedAt >= 600_000) {
          const usageResponse = await abortable(this.http("https://api.tavily.com/usage", {
            headers, signal: requestSignal,
          }), requestSignal);
          if (!usageResponse.ok) {
            shared.cooldownUntil = this.clock() + (Number(usageResponse.headers.get("Retry-After")) || 600) * 1000;
            throw new ResearchSourceError("usage", usageResponse.status);
          }
          const usage = object(await abortable(usageResponse.json(), requestSignal));
          const account = object(usage.account);
          const key = object(usage.key);
          // Fail closed. Never consume paid credits or proceed on unknown quota.
          if (!finite(account.plan_usage) || !finite(account.plan_limit) || account.plan_limit > 1000 ||
            !["researcher", "free"].includes(String(account.current_plan).toLowerCase()) ||
            !(account.paygo_limit == null || account.paygo_limit === 0) ||
            account.paygo_usage !== 0 || !finite(key.usage) ||
            !(key.limit == null || finite(key.limit))) throw new ResearchLimit("monthly_limit");
          shared.floor = Math.max(shared.floor, account.plan_usage);
          shared.keyFloor = Math.max(shared.keyFloor, key.usage);
          shared.planLimit = account.plan_limit;
          shared.keyLimit = finite(key.limit) ? key.limit : null;
          shared.checkedAt = this.clock();
        }
        if (shared.floor + cost > shared.planLimit ||
          (shared.keyLimit !== null && shared.keyFloor + cost > shared.keyLimit)) throw new ResearchLimit("monthly_limit");
        spent += cost;
        shared.floor += cost;
        shared.keyFloor += cost;
        // Reserve before dispatch. Uncertain failures retain their reservation.
        const response = await abortable(this.http(`https://api.tavily.com/${path}`, {
          method: "POST", headers, body: JSON.stringify(body), signal: requestSignal,
        }), requestSignal);
        if (!response.ok) {
          if (response.status === 432) { shared.floor = shared.planLimit; throw new ResearchLimit("monthly_limit"); }
          if (response.status === 429) shared.cooldownUntil = this.clock() + (Number(response.headers.get("Retry-After")) || 60) * 1000;
          throw new ResearchSourceError(path, response.status);
        }
        const payload = object(await abortable(response.json(), requestSignal));
        const actual = object(payload.usage).credits;
        if (finite(actual) && actual <= cost) { spent -= cost - actual; shared.floor -= cost - actual; shared.keyFloor -= cost - actual; }
        return payload;
      } finally { release(); }
    };

    const items = (payload: Payload, contentKey: string): RawItem[] => {
      if (!Array.isArray(payload.results)) return [];
      return payload.results.flatMap((value: unknown) => {
        const row = object(value);
        if (!publicUrl(row.url) || typeof row[contentKey] !== "string") return [];
        const text = row[contentKey] as string;
        if (!text.trim()) return [];
        const date = typeof row.published_date === "string" ? new Date(row.published_date) : null;
        return [{ source: "search", url: row.url, text,
          ...(typeof row.title === "string" ? { title: row.title } : {}),
          ...(date && Number.isFinite(date.getTime()) ? { postedAt: date } : {}),
          meta: { fullPage: contentKey === "raw_content" },
        }];
      });
    };

    return {
      get creditsReserved() { return spent; }, creditLimit,
      async search(query, signal, options) {
        const depth = options?.depth ?? "basic";
        return items(await request("search", {
          query: query.slice(0, 399), search_depth: depth, max_results: 6,
          ...(options?.domains?.length ? { include_domains: options.domains.slice(0, 5) } : {}),
          topic: options?.topic ?? "general",
          auto_parameters: false, include_answer: false, include_raw_content: false,
          include_usage: true, include_published_date: true,
        }, depth === "advanced" ? 2 : 1, signal), "content");
      },
      async extract(urls, signal, query) {
        const selected = [...new Set(urls.filter(publicUrl))].slice(0, 5);
        if (!selected.length) return [];
        const extracted = items(await request("extract", {
          urls: selected, extract_depth: "basic", format: "text", timeout: 10,
          ...(query?.trim() ? { query: query.slice(0, 399), chunks_per_source: 3 } : {}),
          include_usage: true, include_images: false,
        }, 1, signal), "raw_content");
        return extracted.map((item) => ({ ...item, meta: { ...item.meta, fullPage: !query, targeted: Boolean(query) } }));
      },
    };
  }
}

import type { RawItem } from "@brainstorm/shared";
import { abortable } from "./tavily.js";
import { toPlainText } from "./adapters/hn.js";

const INDICATORS = [
  { id: "SP.POP.TOTL", label: "Population, total", unit: "people", relevant: /./ },
  { id: "IT.NET.USER.ZS", label: "Individuals using the Internet", unit: "% of population", relevant: /software|internet|online|digital|server|app\b|saas/i },
  { id: "EG.ELC.ACCS.ZS", label: "Access to electricity", unit: "% of population", relevant: /power|electric|battery|server|hardware|energy/i },
  { id: "NY.GNP.PCAP.CD", label: "GNI per capita, Atlas method", unit: "current US$", relevant: /income|affordab|cheap|budget|consumer/i },
] as const;

/** Only explicit, unambiguous country names; never infer a country from currency or a city. */
export function researchCountry(context: string): string | null {
  const names = new Intl.DisplayNames(["en"], { type: "region" });
  const found = new Set<string>();
  const text = context.toLowerCase();
  for (let a = 65; a <= 90; a++) for (let b = 65; b <= 90; b++) {
    const code = String.fromCharCode(a, b), name = names.of(code);
    if (name && name !== code && new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").toLowerCase()}\\b`).test(text)) found.add(new Intl.Locale(`und-${code}`).region!);
  }
  for (const [pattern, code] of [[/\b(?:usa|u\.s\.|united states of america)\b/i, "US"], [/\b(?:uk|britain)\b/i, "GB"]] as const) {
    if (pattern.test(context)) found.add(code);
  }
  return found.size === 1 ? [...found][0]! : null;
}

export interface PublicResearchResult { items: RawItem[]; errors: string[] }
/** One instance per run. Its request counter is saved alongside research checkpoints. */
export class PublicResearchSources {
  requests = 0;
  private readonly cache = new Map<string, unknown>();
  constructor(private readonly http: typeof fetch = fetch, readonly limit = 12) {}

  private async get(url: string, signal: AbortSignal): Promise<unknown> {
    signal.throwIfAborted();
    if (this.cache.has(url)) return this.cache.get(url);
    if (this.requests >= this.limit) throw new Error("Public source request limit reached");
    this.requests++;
    const bounded = AbortSignal.any([signal, AbortSignal.timeout(2500)]);
    const response = await abortable(this.http(url, { signal: bounded }), bounded);
    if (!response.ok) throw new Error(`Public source HTTP ${response.status}`);
    const data = await abortable(response.json(), bounded);
    this.cache.set(url, data);
    return data;
  }

  async collect(check: string, context: string, discovered: RawItem[], signal: AbortSignal): Promise<PublicResearchResult> {
    const items: RawItem[] = [], errors: string[] = [];
    const attempt = async (work: () => Promise<void>, source: string) => {
      try { await work(); } catch { signal.throwIfAborted(); errors.push(`${source} unavailable or request limit reached; this is a research gap.`); }
    };
    if (check === "market_size") {
      const country = researchCountry(context);
      if (country) for (const indicator of INDICATORS.filter((entry) => entry.relevant.test(context)).slice(0, 3)) {
        await attempt(async () => {
          const url = `https://api.worldbank.org/v2/country/${country}/indicator/${indicator.id}?format=json&mrnev=1`;
          const data = await this.get(url, signal);
          if (!Array.isArray(data) || !Array.isArray(data[1])) throw new Error("Invalid indicator response");
          const row = data[1][0];
          if (!row || typeof row.value !== "number" || !Number.isFinite(row.value) || typeof row.date !== "string" || !/^\d{4}$/.test(row.date) || row.countryiso3code == null) return;
          const name = new Intl.DisplayNames(["en"], { type: "region" }).of(country)!;
          if (row.country?.id !== country) throw new Error("Wrong country");
          items.push({ source: "world_bank", url, title: `${indicator.label} - ${name}`, text:
            `World Bank indicator ${indicator.id}; country: ${name}; measurement year: ${row.date}; ${indicator.label}: ${row.value}; unit: ${indicator.unit}. Country-level context, not the size of this product market.`,
            meta: { collectionMethod: "world_bank", geography: name, measurementDate: row.date, structured: true } });
        }, "World Bank");
      }
    }
    if (check === "experiences") {
      const ids = discovered.flatMap((item) => {
        const url = new URL(item.url);
        const id = url.hostname === "news.ycombinator.com" && url.pathname === "/item" ? url.searchParams.get("id") : null;
        return id && /^\d+$/.test(id) ? [id] : [];
      });
      for (const id of [...new Set(ids)].slice(0, 2)) await attempt(async () => {
        const queue = [id]; let count = 0;
        let discussionId: string | undefined;
        const first = await this.get(`https://hacker-news.firebaseio.com/v0/item/${id}.json`, signal);
        let ancestor = first;
        for (let depth = 0; ancestor && typeof ancestor === "object" && depth < 4; depth++) {
          const node = ancestor as Record<string, unknown>;
          if (node.type === "story" && Number.isSafeInteger(node.id)) { discussionId = String(node.id); break; }
          if (!Number.isSafeInteger(node.parent) || this.requests >= this.limit) break;
          ancestor = await this.get(`https://hacker-news.firebaseio.com/v0/item/${node.parent}.json`, signal);
        }
        while (queue.length && count++ < 4 && this.requests < this.limit) {
          const itemId = queue.shift()!;
          const raw = await this.get(`https://hacker-news.firebaseio.com/v0/item/${itemId}.json`, signal);
          if (!raw || typeof raw !== "object") continue;
          const row = raw as Record<string, unknown>;
          if (String(row.id) !== itemId || row.deleted || row.dead || !["story", "comment"].includes(String(row.type))) continue;
          if (Array.isArray(row.kids)) queue.push(...row.kids.filter((kid): kid is number => Number.isSafeInteger(kid) && kid > 0).slice(0, 3).map(String));
          const text = typeof row.text === "string" ? toPlainText(row.text) : "";
          if (text.length < 8) continue;
          items.push({ source: "hacker_news", url: `https://news.ycombinator.com/item?id=${itemId}`,
            text, ...(typeof row.title === "string" ? { title: toPlainText(row.title) } : {}),
            ...(typeof row.by === "string" ? { author: row.by } : {}),
            ...(typeof row.time === "number" && Number.isFinite(row.time) ? { postedAt: new Date(row.time * 1000) } : {}),
            meta: { collectionMethod: "hacker_news", discussionId, parentId: row.parent } });
        }
      }, "Hacker News");
    }
    return { items, errors };
  }
}

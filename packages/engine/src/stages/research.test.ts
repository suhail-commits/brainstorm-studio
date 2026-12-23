import { describe, expect, it, vi } from "vitest";
import { ResearchReport, type IdeaSpec, type RawItem, type ResearchFinding } from "@brainstorm/shared";
import { PublicResearchSources, ResearchLimit, type ResearchSearchOptions, type ResearchProvider } from "@brainstorm/sources";
import { parseJson, type LanguageModel, type ModelRequest } from "../model.js";
import { research, coverageFor, independentDiscussion, sourcePreference, sourceRoleFor, uniqueItems, type ResearchCheckpoint } from "./research.js";
import { ResearchBudget, sourcePassages, selectedQuote, publisherMatches, type SourcePassage, type ReadingRow } from "./research-reading.js";

const now = new Date("2026-11-03"), options = { now, emit: () => {}, publicSources: false as const };
const spec: IdeaSpec = { problem: "Make safe toys in India", payer: "Parents in India", currentAlternative: "Existing toys",
  costOfInaction: "Unsafe products", keywords: ["safe toys India"] };
const page = (text = "Acme makes safe toys for children in India.", url = "https://acme.example/product"): RawItem => ({ source: "search", url, text });
function provider(config: { limit?: number; search?: (query: string, index: number) => RawItem[]; pages?: RawItem[]; failFirst?: boolean } = {}) {
  const queries: { query: string; options?: ResearchSearchOptions }[] = [], reads: { urls: string[]; query?: string }[] = [];
  const source: ResearchProvider = { session() {
    let spent = 0;
    return { get creditsReserved() { return spent; }, creditLimit: config.limit ?? 100,
      async search(query, _signal, options) {
        const cost = options?.depth === "advanced" ? 2 : 1;
        if (spent + cost > this.creditLimit) throw new ResearchLimit("credit_limit");
        spent += cost; queries.push({ query, options });
        if (config.failFirst && queries.length === 1) throw new Error("source failed");
        return config.search?.(query, queries.length) ?? config.pages ?? [page()];
      },
      async extract(urls, _signal, query) {
        if (spent + 1 > this.creditLimit) throw new ResearchLimit("credit_limit");
        spent++; reads.push({ urls, query });
        return (config.pages ?? urls.map((url) => page(undefined, url))).filter((entry) => urls.includes(entry.url));
      },
    };
  } };
  return { source, queries, reads };
}
const row = (passage: SourcePassage, over: Partial<ReadingRow> = {}): ReadingRow => ({
  passageIds: [passage.id], kind: "fact", stance: "neutral", sourceRole: "primary", subject: "Acme",
  company: null, reportedDate: null, amount: null, currency: null, investors: [], ...over,
});
function modelFor(config: {
  select?: (passages: SourcePassage[], check: string) => ReadingRow[];
  accepted?: number[];
  leads?: { item: number; name: string; relationship: "direct" | "alternative" }[];
  invalid?: boolean;
  evidence?: unknown[];
  plan?: { id: string; query: string; domains?: string[] }[];
} = {}) {
  const calls: ModelRequest[] = [];
  const model: LanguageModel = { id: "offline", async complete(request) {
    calls.push(request);
    if (request.system.startsWith("Plan focused")) return JSON.stringify(config.plan ?? []);
    if (request.system.startsWith("Select numbered passages")) {
      if (config.invalid) return "not json";
      const passages = parseJson<SourcePassage[]>(request.prompt.split("Passages:\n")[1]!)!;
      const check = request.prompt.split("Check: ")[1]!.split("\nSources:")[0]!;
      const schema = request.responseSchema!.schema as { properties: { findings: { items: { properties: { kind: { enum: string[] } } } } } };
      return JSON.stringify({ findings: (config.select?.(passages, check) ?? []).filter((row) => schema.properties.findings.items.properties.kind.enum.includes(row.kind)) });
    }
    if (request.system.startsWith("Discover company leads")) return JSON.stringify({ leads: config.leads ?? [] });
    if (request.system.startsWith("Check candidate passages")) {
      const candidates = parseJson<unknown[]>(request.prompt.split("Candidates:\n")[1]!)!;
      return JSON.stringify({ accepted: config.accepted ?? candidates.map((_candidate, index) => index) });
    }
    if (request.system.includes("structured evidence rows")) return JSON.stringify(config.evidence ?? []);
    if (request.system.startsWith("You list products")) return '["Acme"]';
    if (request.system.includes("market's shape")) return "hardware";
    return "[]";
  } };
  return { model, calls };
}
const memo = () => {
  const saved = new Map<string, unknown>();
  const checkpoint: ResearchCheckpoint = async (id, work) => {
    if (!saved.has(id)) saved.set(id, JSON.parse(JSON.stringify(await work())));
    return JSON.parse(JSON.stringify(saved.get(id)));
  };
  return { checkpoint, saved };
};

describe("evidence coverage", () => {
  it("prefers community accounts for customers and official products for competition", () => {
    const vendor = page(), forum = page("A firsthand experience.", "https://community.example/thread");
    const leads = [{ name: "Acme", originUrl: vendor.url, relationship: "direct" as const }];
    expect(sourcePreference(forum, { id: "experiences" }, leads)).toBeGreaterThan(sourcePreference(vendor, { id: "experiences" }, leads));
    expect(sourcePreference(vendor, { id: "features" }, leads)).toBeGreaterThan(sourcePreference(forum, { id: "features" }, leads));
  });
  const finding = (kind: ResearchFinding["kind"], overrides: Partial<ResearchFinding> = {}): ResearchFinding => ({
    id: "one", questionId: "funding", kind, quote: "Original disclosed fact with its qualifications.", url: "https://example.com/one", sourceRole: "primary", stance: "neutral", retrievedAt: now, ...overrides,
  });
  const check = (id: string, kinds: ResearchFinding["kind"][]) => ({ id, kinds, prompt: id, attempts: 1 });
  it("funding never completes valuation coverage", () => {
    const rounds = [finding("funding_round", { company: "Acme", amount: "USD 5m", reportedDate: "2025" })];
    expect(coverageFor(check("funding", ["funding_round"]), rounds).status).toBe("answered");
    expect(coverageFor(check("valuation", ["valuation"]), rounds).status).toBe("unknown");
    expect(coverageFor(check("valuation", ["valuation"]), [finding("valuation", { amount: "USD 10m" })]).status).toBe("partial");
  });
  it("groups several comments from the same Reddit or HN discussion", () => {
    const accounts = ["a", "b", "c"].map((id) => finding("customer_account", { sourceRole: "customer", url: `https://www.reddit.com/r/selfhosted/comments/thread/title/${id}` }));
    expect(new Set(accounts.map(independentDiscussion)).size).toBe(1);
    expect(coverageFor(check("experiences", ["customer_account"]), accounts).status).toBe("partial");
    const hn = accounts.map((account, index) => ({ ...account, url: `https://news.ycombinator.com/item?id=${index}`, discussionId: "story" }));
    expect(new Set(hn.map(independentDiscussion)).size).toBe(1);
  });
  it("retains market uncertainty until scope and period are supported", () => {
    const market = check("market_size", ["market_size", "market_context"]);
    expect(coverageFor(market, [finding("market_context", { geography: "India", measurementDate: "2024" })]).status).toBe("partial");
    expect(coverageFor(market, [finding("market_size")]).status).toBe("partial");
    expect(coverageFor(market, [finding("market_size", { geography: "India", measurementDate: "2024" })]).status).toBe("answered");
  });
});

describe("research with original passages", () => {
  it("gives every check its first pass before revisiting a discovered company", async () => {
    const source = provider();
    const model = modelFor({ leads: [{ item: 0, name: "Acme", relationship: "direct" }] });
    const result = await research(spec, source.source, model.model, options);
    const checks = result.report.questions.flatMap((question) => question.coverage ?? []);
    expect(checks).toHaveLength(10);
    expect(checks.every((check) => check.searches > 0)).toBe(true);
    expect(source.queries.slice(0, 10).every((entry) => !entry.query.startsWith("Acme"))).toBe(true);
    expect(source.queries.findIndex((entry) => entry.query.startsWith("Acme"))).toBeGreaterThanOrEqual(10);
    expect(source.queries[3]?.options?.topic).toBe("general");
    expect(source.queries.some((entry) => entry.query.includes("funding") && entry.options?.topic === "news")).toBe(true);
  });
  it("falls back to broad searches when a preferred review domain is empty", async () => {
    const source = provider({ search: () => [] });
    const model = modelFor({ plan: [{ id: "experiences", query: "home server firsthand reviews", domains: ["reddit.com"] }] });
    await research(spec, source.source, model.model, { ...options, focus: { id: "customer_need", area: "customers", question: "Find firsthand server experiences" } });
    expect(source.queries[0]?.options?.domains).toEqual(["reddit.com"]);
    expect(source.queries[1]?.options?.domains).toBeUndefined();
    expect(source.queries[1]?.query).toContain("home server");
  });
  it("verifies free API data and keeps country context separate from market size", async () => {
    const source = provider({ search: () => [] });
    const http = async () => new Response(JSON.stringify([{}, [{ country: { id: "IN" }, countryiso3code: "IND", date: "2023", value: 1000 }]]));
    const model = modelFor({ select: (passages, check) => check.includes("original statistics") ? [row(passages[0]!, { kind: "market_context", subject: "World Bank" })] : [] });
    const publicSources = new PublicResearchSources(http);
    const result = await research(spec, source.source, model.model, { ...options, publicSources,
      focus: { id: "market", area: "market", question: "Research market size and trends" } });
    expect(publicSources.requests).toBe(1);
    expect(result.report.findings[0]).toMatchObject({ kind: "market_context", collectionMethod: "world_bank", geography: "India", measurementDate: "2023" });
    expect(result.report.questions[0]?.status).toBe("partial");
    expect(result.report.questions[0]?.coverage?.every((check) => check.status !== "answered")).toBe(true);
    expect(model.calls.some((request) => request.system.startsWith("Check candidate") && request.prompt.includes("Country-level context"))).toBe(true);
    expect(source.reads).toHaveLength(0);
  });
  it("does not accept unverified API observations", async () => {
    const source = provider({ search: () => [] });
    const publicSources = new PublicResearchSources(async () => new Response(JSON.stringify([{}, [{ country: { id: "IN" }, countryiso3code: "IND", date: "2023", value: 1000 }]])));
    const model = modelFor({ select: (passages) => [row(passages[0]!, { kind: "market_context" })], accepted: [] });
    const result = await research(spec, source.source, model.model, { ...options, publicSources, focus: { id: "market", area: "market", question: "Market size" } });
    expect(result.report.findings).toEqual([]);
  });
  it.each([
    { business: "An AI meeting assistant for freelancers", keyword: "AI meeting notes", feature: "Acme produces meeting notes and action items for freelancers using Zoom.", price: "Acme meeting notes cost USD 10 per user each month.", account: "I use Acme after client meetings and it saves me time writing the action items." },
    { business: "Affordable home servers for developers in India", keyword: "small home servers India", feature: "Acme sells small 8GB home servers for developers in India.", price: "Acme home servers are listed at INR 9000, excluding delivery.", account: "I run my development sandbox on an Acme home server and can change its operating system." },
    { business: "Dog walking for working owners in Bengaluru", keyword: "dog walking Bengaluru", feature: "Acme offers weekday dog walking for working dog owners in Bengaluru.", price: "Acme lists a weekday dog walk in Bengaluru at INR 300.", account: "I book Acme for weekday walks while I work, but my walker arrived late twice." },
  ])("retains useful facts across core areas for $business", async ({ business, keyword, feature, price, account }) => {
    const entries = [page(feature), page(price, "https://acme.example/pricing"), page(account, "https://forum.example/acme-review")];
    const source = provider({ pages: entries, search: (query) => [query.includes("pricing") ? entries[1]! : query.includes("experiences") ? entries[2]! : entries[0]!] });
    const model = modelFor({ select: (passages, check) => check.includes("real alternatives") ? [row(passages[0]!)]
      : check.includes("charge customers") ? [row(passages[0]!, { kind: "price" })]
      : check.includes("firsthand") ? [row(passages[0]!, { kind: "customer_account", sourceRole: "customer" })] : [] });
    const result = await research({ ...spec, problem: business, keywords: [keyword] }, source.source, model.model, options);
    expect(result.report.findings).toHaveLength(3);
    expect(result.report.findings.map((finding) => finding.quote)).toEqual([feature, account, price]);
    expect(new Set(result.report.findings.map((finding) => finding.questionId)).size).toBe(3);
    expect(result.report.questions.find((question) => question.id === "funding")?.status).toBe("unknown");
  });
  it("checks core facts before funding and costs, without blind follow-ups", async () => {
    const source = provider();
    const result = await research(spec, source.source, modelFor().model, options);
    expect(source.queries.slice(0, 3).map((query) => query.query).join(" ")).toMatch(/features.*experiences.*pricing/);
    expect(result.report.questions).toHaveLength(7);
    expect(result.report.questions.every((question) => question.searches > 0)).toBe(true);
    expect(result.report.stopReason).toBe("no_progress");
    expect(source.queries).toHaveLength(10);
    expect(source.reads).toHaveLength(1);
    expect(result.report.creditsReserved).toBe(11);
    expect(ResearchReport.safeParse(JSON.parse(JSON.stringify(result.report))).success).toBe(true);
  });
  it("does not repeatedly search genuinely empty results", async () => {
    const source = provider({ search: () => [] });
    const result = await research(spec, source.source, modelFor().model, options);
    expect(result.report.creditsReserved).toBe(10);
    expect(result.report.findings).toEqual([]);
    expect(result.report.questions.every((question) => question.status === "unknown")).toBe(true);
  });
  it("follows a discovered company even before any finding is accepted", async () => {
    const source = provider({ search: (_query, index) => index === 1
      ? [page("Acme and OtherCo offer safe toys.", "https://reviews.example/roundup")]
      : [page()] });
    const model = modelFor({ leads: [{ item: 0, name: "Acme", relationship: "direct" }],
      select: (passages) => source.queries.length === 1 ? [] : [row(passages[0]!)] });
    const result = await research(spec, source.source, model.model, { ...options,
      focus: { id: "alternatives", area: "competition", question: "Find alternatives for safe toys" } });
    expect(source.queries).toHaveLength(2);
    expect(source.queries[1]?.query).toContain("Acme");
    expect(result.report.findings[0]?.url).toBe("https://acme.example/product");
    expect(result.report.questions[0]?.status).toBe("answered");
  });
  it("ignores invented company leads that never appeared in retrieved results", async () => {
    const source = provider();
    await research(spec, source.source, modelFor({ leads: [{ item: 0, name: "InventedCo", relationship: "direct" }] }).model, options);
    expect(source.queries.some((entry) => entry.query.includes("InventedCo"))).toBe(false);
    expect(source.queries).toHaveLength(10);
  });
  it("copies exact text and rejects invented passage IDs", async () => {
    const source = provider({ pages: [page("Acme: Toys cost INR 500. Shipping is excluded.")] });
    const model = modelFor({ select: (passages, check) => check.includes("charge customers") ? [
      row(passages[0]!, { kind: "price", amount: "INR 500", currency: "INR" }),
      row(passages[0]!, { kind: "price", passageIds: ["invented_id"] }),
    ] : [] });
    const result = await research(spec, source.source, model.model, options);
    expect(result.report.findings).toHaveLength(1);
    expect(result.report.findings[0]?.quote).toBe("Acme: Toys cost INR 500. Shipping is excluded.");
    expect(result.report.questions.find((question) => question.id === "economics")?.status).toBe("partial");
  });
  it("retains exact funding disclosures and drops invented metadata", async () => {
    const text = "Acme raised USD 5 million on 1 May 2025 from Example Capital.";
    const source = provider({ pages: [page(text, "https://acme.example/news")] });
    const model = modelFor({ select: (passages, check) => check.includes("funding rounds") ? [row(passages[0]!, {
      kind: "funding_round", company: "Acme", reportedDate: "1 May 2025", amount: "USD 5 million", currency: "USD",
      investors: ["Example Capital", "Invented Investor"],
    })] : [] });
    const result = await research(spec, source.source, model.model, options);
    expect(result.report.findings).toHaveLength(1);
    expect(result.report.findings[0]).toMatchObject({ amount: "USD 5 million", investors: ["Example Capital"] });
    expect(result.report.questions.find((question) => question.id === "funding")?.status).toBe("partial");
  });
  it("keeps different coverage links for one funding event without counting two rounds", async () => {
    const entries = [page("Acme raised USD 5 million on 1 May 2025, the newspaper reports.", "https://paper.example/acme"),
      page("Acme announced USD 5 million on 1 May 2025 from investors.", "https://acme.example/announcement")];
    const source = provider({ pages: entries });
    const model = modelFor({ select: (passages, check) => check.includes("funding rounds") ? passages.map((passage) => row(passage, {
      kind: "funding_round", company: "Acme", reportedDate: "1 May 2025", amount: "USD 5 million", currency: "USD",
    })) : [] });
    const result = await research(spec, source.source, model.model, { ...options, focus: { id: "funding", area: "money", question: "Check funding and valuation" } });
    expect(result.report.findings).toHaveLength(1);
    expect(result.report.findings[0]).toMatchObject({ url: entries[1]!.url, sourceRole: "primary", supportingSources: [{ url: entries[0]!.url, sourceRole: "secondary" }] });
    expect(result.report.questions[0]?.coverage?.find((check) => check.id === "valuation")?.status).toBe("unknown");
  });
  it("keeps credible reported funding separate from official confirmation", async () => {
    const source = provider({ pages: [page("Acme raised USD 5 million on 1 May 2025.", "https://newspaper.example/acme-funding")] });
    const model = modelFor({ select: (passages, check) => check.includes("funding rounds") ? [row(passages[0]!, {
      kind: "funding_round", company: "Acme", reportedDate: "1 May 2025", amount: "USD 5 million",
    })] : [] });
    const result = await research(spec, source.source, model.model, options);
    expect(result.report.findings[0]?.sourceRole).toBe("secondary");
    expect(result.report.questions.find((question) => question.id === "funding")?.status).toBe("partial");
    expect(result.extracted.evidence).toEqual([]);
  });
  it("lets an official company blog support its own feature claim", async () => {
    const source = provider({ pages: [page("Acme offers a warranty on its safe toys.", "https://acme.example/blog/acme-vs-others")] });
    const model = modelFor({ select: (passages, check) => check.includes("real alternatives") ? [row(passages[0]!)] : [] });
    const result = await research(spec, source.source, model.model, options);
    expect(result.report.findings[0]?.sourceRole).toBe("primary");
    expect(source.queries.every((query) => !query.query.includes("-inurl:"))).toBe(true);
  });
  it("rejects irrelevant literal passages in the separate context check", async () => {
    const source = provider({ pages: [page("Ash collection and delivery costs INR 2000.")] });
    const model = modelFor({ select: (passages) => [row(passages[0]!, { kind: "price" })], accepted: [] });
    expect((await research(spec, source.source, model.model, options)).report.findings).toEqual([]);
  });
  it("preserves opposing customer accounts without inferring whole-market demand", async () => {
    const entries = [page("I bought Acme toys and delivery was fast.", "https://reviews.example/one"),
      page("I bought Acme toys and delivery was late.", "https://forum.example/two")];
    const source = provider({ pages: entries });
    const model = modelFor({ select: (passages, check) => check.includes("firsthand") ? passages.map((passage, index) => row(passage, {
      kind: "customer_account", sourceRole: "customer", stance: index === 0 ? "supporting" : "challenging",
    })) : [] });
    const result = await research(spec, source.source, model.model, options);
    expect(result.report.findings.map((finding) => finding.stance)).toEqual(["supporting", "challenging"]);
    expect(result.report.questions.find((question) => question.id === "customer_need")?.status).toBe("partial");
  });
  it("can read separate firsthand accounts on the same community host", async () => {
    const entries = [1, 2, 3].map((index) => page(`I bought Acme toys and this is my original experience number ${index}.`, `https://forum.example/review-${index}`));
    const source = provider({ pages: entries });
    const model = modelFor({ select: (passages, check) => check.includes("firsthand") ? passages.map((passage) => row(passage, {
      kind: "customer_account", sourceRole: "customer",
    })) : [] });
    const result = await research(spec, source.source, model.model, options);
    expect(result.report.questions.find((question) => question.id === "customer_need")?.status).toBe("answered");
    expect(result.report.findings).toHaveLength(3);
  });
  it("uses the configured verifier and provides surrounding source context", async () => {
    const source = provider();
    const reader = modelFor({ select: (passages) => [row(passages[0]!)] });
    const verifier = modelFor();
    await research(spec, source.source, reader.model, { ...options, verifier: verifier.model });
    expect(verifier.calls.some((request) => request.prompt.includes('"context":'))).toBe(true);
    expect(reader.calls.some((request) => request.system.startsWith("Check candidate passages"))).toBe(false);
  });
  it("falls back on saved passages when the preferred verifier is unavailable, without another web request", async () => {
    const source = provider(), reader = modelFor({ select: (passages) => [row(passages[0]!)] });
    const unavailable: LanguageModel = { id: "preferred", async complete() { throw new Error("preferred: HTTP 503"); } };
    const result = await research(spec, source.source, reader.model, { ...options, verifier: unavailable,
      focus: { id: "alternatives", question: "Find alternatives", area: "competition" } });
    expect(result.report.findings).toHaveLength(1);
    expect(source.queries).toHaveLength(1); expect(source.reads).toHaveLength(1);
    expect(reader.calls.filter((request) => request.system.startsWith("Check candidate passages"))).toHaveLength(1);
  });
  it("never retries a semantic rejection with a more agreeable model", async () => {
    const source = provider(), reader = modelFor({ select: (passages) => [row(passages[0]!)] });
    const rejector: LanguageModel = { ...modelFor({ accepted: [] }).model, id: "preferred" };
    const result = await research(spec, source.source, reader.model, { ...options, verifier: rejector });
    expect(result.report.findings).toEqual([]);
    expect(reader.calls.some((request) => request.system.startsWith("Check candidate passages"))).toBe(false);
  });
  it("does not repeatedly call a preferred verifier that has already become unavailable", async () => {
    let preferredCalls = 0;
    const source = provider(), reader = modelFor({ select: (passages) => [row(passages[0]!)] });
    const unavailable: LanguageModel = { id: "preferred", async complete() { preferredCalls++; throw new Error("preferred: HTTP 429"); } };
    const result = await research(spec, source.source, reader.model, { ...options, verifier: unavailable });
    expect(preferredCalls).toBe(1);
    expect(reader.calls.filter((request) => request.system.startsWith("Check candidate passages")).length).toBeGreaterThan(1);
    expect(result.report.findings.length).toBeGreaterThan(0);
  });
  it("does not dispatch work when replay starts after the deadline", async () => {
    const source = provider(), model = modelFor();
    const result = await research(spec, source.source, model.model, { ...options, startedAt: Date.now() - 200_000 });
    expect(result.report.stopReason).toBe("time_limit");
    expect(source.queries).toHaveLength(0); expect(model.calls).toHaveLength(0);
  });
  it("does not buy searches when the reader model is already rate-limited", async () => {
    const source = provider(); let calls = 0;
    const model: LanguageModel = { id: "limited", async complete() { calls++; throw new Error("limited: HTTP 429"); } };
    const result = await research(spec, source.source, model, options);
    expect(result.report.stopReason).toBe("source_error");
    expect(calls).toBe(1); expect(source.queries).toHaveLength(0); expect(source.reads).toHaveLength(0);
  });
  it("retries malformed reading locally once and stops repeated failures", async () => {
    const source = provider(), model = modelFor({ invalid: true });
    const result = await research(spec, source.source, model.model, options);
    expect(result.report.stopReason).toBe("source_error");
    expect(source.queries).toHaveLength(2);
    expect(source.reads).toHaveLength(1);
    expect(model.calls.filter((request) => request.system.startsWith("Select numbered passages"))).toHaveLength(4);
    expect(result.report.creditsReserved).toBe(3);
  });
  it("continues after one source failure", async () => {
    const source = provider({ failFirst: true });
    const result = await research(spec, source.source, modelFor().model, options);
    expect(result.report.errors).toHaveLength(1);
    expect(result.report.questions.every((question) => question.searches > 0)).toBe(true);
  });
  it("replays saved leads, source reads, failures and credit totals without repeating side effects", async () => {
    const source = provider(); const { checkpoint } = memo();
    const model = modelFor({ select: (passages, check) => check.includes("real alternatives") ? [row(passages[0]!)] : [] });
    const first = await research(spec, source.source, model.model, { ...options, checkpoint });
    const counts = [source.queries.length, source.reads.length, model.calls.length];
    const replay = await research(spec, source.source, model.model, { ...options, checkpoint });
    expect([source.queries.length, source.reads.length, model.calls.length]).toEqual(counts);
    expect(replay.report.findings).toEqual(first.report.findings);
    expect(replay.report.creditsReserved).toBe(first.report.creditsReserved);
  });
  it("limits focused research to the requested topic", async () => {
    const source = provider({ search: () => [] });
    const result = await research(spec, source.source, modelFor().model, { ...options,
      focus: { id: "abcd1234_funding", question: "What did Acme raise?", area: "money" } });
    expect(result.report.questions).toHaveLength(1);
    expect(source.queries).toHaveLength(2);
    expect(result.report.questions[0]?.id).toBe("abcd1234_funding");
  });
  it("preserves findings when later model work hits the deadline", async () => {
    const source = provider(); const working = modelFor({ select: (passages) => [row(passages[0]!)] }); let reads = 0;
    const model: LanguageModel = { id: "slow", complete: (request) => request.system.startsWith("Select numbered passages") && ++reads > 1
      ? new Promise(() => {}) : working.model.complete(request) };
    // A controlled clock: with a few real milliseconds, the first read raced its own time slice.
    vi.useFakeTimers();
    let result: Awaited<ReturnType<typeof research>>;
    try {
      const pending = research(spec, source.source, model, { ...options, deadlineMs: 20_000 });
      await vi.advanceTimersByTimeAsync(20_000);
      result = await pending;
    } finally { vi.useRealTimers(); }
    expect(result.report.stopReason).toBe("time_limit");
    expect(result.report.findings).toHaveLength(1);
    expect(result.report.questions.some((question) => question.status === "unchecked")).toBe(true);
  });
  it("cancels without losing collected findings", async () => {
    const controller = new AbortController(), source = provider();
    const model = modelFor({ select: (passages) => [row(passages[0]!)] });
    const result = await research(spec, source.source, model.model, { ...options, signal: controller.signal,
      onProgress: async () => { controller.abort(); } });
    expect(result.report.stopReason).toBe("cancelled");
    expect(result.report.findings).toHaveLength(1);
    expect(source.queries).toHaveLength(1);
  });
  it("does not turn a verified vendor feature into praise in the verdict extractor", async () => {
    const text = "Acme makes safe toys that parents say make play easier.";
    const source = provider({ pages: [page(text)] });
    const model = modelFor({ select: (passages) => [row(passages[0]!)],
      evidence: [{ item: 0, kind: "praise", competitor: "Acme", theme: "ease of use", quote: text }] });
    const result = await research(spec, source.source, model.model, options);
    expect(result.report.findings.length).toBeGreaterThan(0);
    expect(result.extracted.evidence).toEqual([]);
  });
  it("retains genuine firsthand evidence for the deterministic rubric", async () => {
    const text = "I bought Acme toys and my delivery arrived three weeks late.";
    const source = provider({ pages: [page(text)] });
    const model = modelFor({ select: (passages, check) => check.includes("firsthand") ? [row(passages[0]!, { kind: "customer_account", sourceRole: "customer" })] : [],
      evidence: [{ item: 0, kind: "complaint", competitor: "Acme", theme: "late delivery", quote: text }] });
    const result = await research(spec, source.source, model.model, options);
    expect(result.extracted.evidence[0]?.quote).toBe(text);
  });
});

describe("source and budget boundaries", () => {
  it("distinguishes a publisher's own facts from its claims about competitors", () => {
    expect(sourceRoleFor("https://acme.example/blog/acme-vs-other", "primary", "Acme")).toBe("primary");
    expect(sourceRoleFor("https://acme.example/blog/acme-vs-other", "primary", "Other")).toBe("secondary");
    expect(sourceRoleFor("https://tracxn.com/d/acme", "primary", "Acme")).toBe("secondary");
    expect(publisherMatches("https://acme-scams.example", "Acme")).toBe(false);
  });
  it("deduplicates URL variants and syndicated copies", () => {
    expect(uniqueItems([page(), { ...page(), url: page().url + "?utm_source=copy" }, page(undefined, "https://copy.example")])).toHaveLength(1);
  });
  it("cannot fabricate, skip, mix pages or bridge missing chunks with passage IDs", () => {
    const items = [page("Acme has a monthly plan.\n\nShipping is excluded. [...] Only an annual plan includes delivery."), page("Other text about a different source.")];
    const passages = sourcePassages(items);
    expect(selectedQuote([passages[0]!.id], passages, items)?.quote).toBe("Acme has a monthly plan.");
    expect(selectedQuote([passages[0]!.id, passages[2]!.id], passages, items)).toBeNull();
    expect(selectedQuote([passages[0]!.id, passages.at(-1)!.id], passages, items)).toBeNull();
    expect(selectedQuote(["made_up"], passages, items)).toBeNull();
  });
  it("expands in twenty-credit steps only after fresh progress, never above 100", () => {
    const budget = new ResearchBudget(100);
    expect(budget.reserve(19, 1)).toBe(true);
    expect(budget.reserve(20, 1)).toBe(false);
    budget.advance(); expect(budget.reserve(20, 2)).toBe(true); expect(budget.allowance).toBe(40);
    expect(budget.reserve(40, 1)).toBe(false);
    const replay = new ResearchBudget(100); replay.restore(budget.snapshot());
    expect(replay.reserve(40, 1)).toBe(false);
    for (const spent of [40, 60, 80]) { replay.advance(); expect(replay.reserve(spent, 1)).toBe(true); }
    replay.advance(); expect(replay.reserve(100, 1)).toBe(false);
  });
  it("honours smaller focused and remaining run limits", () => {
    const budget = new ResearchBudget(5); budget.advance();
    expect(budget.reserve(4, 1)).toBe(true); expect(budget.reserve(5, 1)).toBe(false);
  });
});

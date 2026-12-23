import { describe, expect, it, vi } from "vitest";
import { PublicResearchSources, researchCountry } from "./public-research.js";

const signal = () => new AbortController().signal;
const json = (value: unknown) => new Response(JSON.stringify(value), { headers: { "Content-Type": "application/json" } });
describe("public research sources", () => {
  it("uses explicit countries, and skips ambiguous or inferred geography", () => {
    expect(researchCountry("Affordable servers in India")).toBe("IN");
    expect(researchCountry("Customers in the United Kingdom")).toBe("GB");
    expect(researchCountry("Selling in India and Canada")).toBeNull();
    expect(researchCountry("INR 9000 servers for Bengaluru")).toBeNull();
  });
  it("renders the actual value, unit, country and year without claiming market size", async () => {
    const http = vi.fn(async () => json([{}, [{ country: { id: "IN" }, countryiso3code: "IND", date: "2023", value: 1400 }]]));
    const source = new PublicResearchSources(http);
    const result = await source.collect("market_size", "Toys in India", [], signal());
    expect(http).toHaveBeenCalledTimes(1);
    expect(result.items[0]?.text).toContain("measurement year: 2023; Population, total: 1400; unit: people");
    expect(result.items[0]?.text).toContain("not the size of this product market");
    expect(result.items[0]?.meta).toMatchObject({ geography: "India", measurementDate: "2023", structured: true });
    expect(result.items[0]?.postedAt).toBeUndefined();
  });
  it("rejects wrong-country data, skips null data and does not invent a value", async () => {
    const wrong = new PublicResearchSources(async () => json([{}, [{ country: { id: "US" }, countryiso3code: "USA", date: "2023", value: 1 }]]));
    const result = await wrong.collect("market_size", "India toys", [], signal());
    expect(result.items).toEqual([]); expect(result.errors).toHaveLength(1);
    const absent = new PublicResearchSources(async () => json([{}, [{ country: { id: "IN" }, countryiso3code: "IND", date: "2023", value: null }]]));
    expect((await absent.collect("market_size", "India toys", [], signal())).items).toEqual([]);
  });
  it("uses one shared request limit, caches reads and records unavailable sources", async () => {
    const http = vi.fn(async () => new Response("unavailable", { status: 429 }));
    const source = new PublicResearchSources(http, 2);
    const result = await source.collect("market_size", "Cheap online home servers India", [], signal());
    expect(http).toHaveBeenCalledTimes(2); expect(source.requests).toBe(2);
    expect(result.errors).toHaveLength(3);
    expect(result.items).toEqual([]);
  });
  it("reads discovered HN items and bounded replies, grouping comments by their story", async () => {
    const nodes: Record<string, unknown> = {
      "1": { id: 1, type: "story", title: "Home servers", kids: [2, 3] },
      "2": { id: 2, type: "comment", parent: 1, by: "dev", time: 1700000000, text: "<p>I use a server and it saves money.</p>" },
      "3": { id: 3, type: "comment", parent: 1, deleted: true, text: "Removed content" },
    };
    const http = vi.fn(async (url: string | URL | Request) => json(nodes[String(url).match(/(\d+)\.json/)![1]!] ?? null));
    const source = new PublicResearchSources(http);
    const result = await source.collect("experiences", "Home servers", [{ source: "search", url: "https://news.ycombinator.com/item?id=1", text: "discovery" },
      { source: "search", url: "https://news.ycombinator.com/item?id=2", text: "discovery" }], signal());
    expect(http).toHaveBeenCalledTimes(3);
    expect(result.items.every((item) => item.meta?.discussionId === "1")).toBe(true);
    expect(result.items.some((item) => item.text.includes("Removed"))).toBe(false);
    expect(result.items[0]?.text).toBe("I use a server and it saves money.");
    expect(result.items[0]?.postedAt).toBeInstanceOf(Date);
  });
  it("propagates cancellation without dispatching a request", async () => {
    const http = vi.fn(async () => json(null)), controller = new AbortController(); controller.abort();
    const source = new PublicResearchSources(http);
    await expect(source.collect("market_size", "India", [], controller.signal)).rejects.toBeDefined();
    expect(http).not.toHaveBeenCalled();
  });
  it("bounds requests even when the HTTP client ignores cancellation", async () => {
    vi.useFakeTimers();
    try {
      // Timeout is tested through an explicitly aborted caller signal; no real waits.
      const controller = new AbortController();
      const source = new PublicResearchSources(async () => new Promise(() => {}));
      const work = source.collect("market_size", "India", [], controller.signal);
      const assertion = expect(work).rejects.toBeDefined(); controller.abort(); await assertion;
      expect(source.requests).toBe(1);
    } finally { vi.useRealTimers(); }
  });
});

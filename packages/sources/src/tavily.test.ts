import { describe, expect, it } from "vitest";
import { TavilyResearch } from "./tavily.js";

let counter = 0;
function fixture(options: { usage?: Record<string, unknown>; status?: number; actual?: number; fail?: boolean; limit?: number } = {}) {
  const calls: { url: string; init?: RequestInit }[] = [];
  const http = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input); calls.push({ url, init });
    if (url.endsWith("/usage")) return Response.json(options.usage ?? {
      key: { usage: 0, limit: null },
      account: { current_plan: "Researcher", plan_usage: 0, plan_limit: 1000, paygo_usage: 0, paygo_limit: null },
    }, { status: options.status ?? 200 });
    if (options.fail) throw new Error("uncertain network failure");
    return Response.json({ usage: { credits: options.actual ?? 1 }, results: [
      { url: "https://vendor.example/pricing", title: "Prices", content: "Costs $20 per month", raw_content: "Costs $20 per month" },
      { url: "javascript:invalid", content: "untrusted" },
    ] });
  }) as typeof fetch;
  const client = new TavilyResearch(`test-${++counter}`, http, options.limit);
  return { client, calls };
}
const signal = () => new AbortController().signal;

describe("Tavily free research budget", () => {
  it("permits an explicitly configured hundred-credit ceiling and caps concurrent calls before dispatch", async () => {
    const { client, calls } = fixture({ limit: 100 }); const session = client.session();
    const results = await Promise.allSettled(Array.from({ length: 103 }, () => session.search("test", signal())));
    expect(session.creditLimit).toBe(100);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(100);
    expect(calls.filter((call) => call.url.endsWith("/search"))).toHaveLength(100);
    expect(session.creditsReserved).toBe(100);
    expect(fixture({ limit: 500 }).client.session().creditLimit).toBe(100);
  });
  it("reserves advanced-search costs and sends domain filters explicitly", async () => {
    const { client, calls } = fixture({ limit: 2, actual: 2 }); const session = client.session();
    await session.search("Acme funding", signal(), { depth: "advanced", domains: ["acme.example"], topic: "news" });
    expect(JSON.parse(String(calls[1]?.init?.body))).toMatchObject({ search_depth: "advanced", include_domains: ["acme.example"], topic: "news", auto_parameters: false });
    expect(session.creditsReserved).toBe(2);
    await expect(session.search("again", signal())).rejects.toMatchObject({ reason: "credit_limit" });
    expect(calls).toHaveLength(2);
  });
  it("refreshes quota after ten minutes and respects external usage", async () => {
    let time = Date.UTC(2026, 9, 25); let usageCalls = 0; let searches = 0;
    const http = (async (input: string | URL | Request) => {
      if (String(input).endsWith("/usage")) {
        usageCalls++;
        return Response.json({ key: { usage: 0, limit: null }, account: { current_plan: "Researcher",
          plan_usage: usageCalls === 1 ? 0 : 1000, plan_limit: 1000, paygo_usage: 0, paygo_limit: null } });
      }
      searches++; return Response.json({ results: [], usage: { credits: 1 } });
    }) as typeof fetch;
    const client = new TavilyResearch(`expiry-${++counter}`, http, 20, () => time);
    await client.session().search("one", signal());
    await client.session().search("two", signal());
    expect(usageCalls).toBe(1);
    time += 600_001;
    await expect(client.session().search("three", signal())).rejects.toMatchObject({ reason: "monthly_limit" });
    expect(usageCalls).toBe(2); expect(searches).toBe(2);
  });
  it("respects the key's smaller allowance across cached concurrent sessions", async () => {
    const { client, calls } = fixture({ usage: { key: { usage: 0, limit: 1 },
      account: { current_plan: "Researcher", plan_usage: 0, plan_limit: 1000, paygo_usage: 0, paygo_limit: null } } });
    await client.session().search("one", signal());
    await expect(client.session().search("two", signal())).rejects.toMatchObject({ reason: "monthly_limit" });
    expect(calls).toHaveLength(2);
  });
  it("caches the quota check, reserves each request, and prevents auto upgrades", async () => {
    const { client, calls } = fixture(); const session = client.session();
    expect(await session.search("test", signal())).toHaveLength(1);
    await session.extract(["https://vendor.example/pricing"], signal());
    expect(calls.map((call) => new URL(call.url).pathname)).toEqual(["/usage", "/search", "/extract"]);
    expect(JSON.parse(String(calls[1]?.init?.body))).toMatchObject({ search_depth: "basic", auto_parameters: false, include_usage: true });
    expect(session.creditsReserved).toBe(2);
  });
  it("caps concurrent calls in a run at twenty, before dispatch", async () => {
    const { client, calls } = fixture(); const session = client.session();
    const results = await Promise.allSettled(Array.from({ length: 23 }, () => session.search("test", signal())));
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(20);
    expect(calls.filter((call) => call.url.endsWith("/search"))).toHaveLength(20);
    expect(session.creditsReserved).toBe(20);
    expect(results[22]).toMatchObject({ status: "rejected", reason: { reason: "credit_limit" } });
  });
  it("extracts question-focused text chunks without upgrading search depth", async () => {
    const { client, calls } = fixture();
    await client.session().extract(["https://vendor.example/pricing"], signal(), "What features does the product offer?");
    const payload = JSON.parse(String(calls.find((call) => call.url.endsWith("/extract"))?.init?.body));
    expect(payload).toMatchObject({ format: "text", extract_depth: "basic", chunks_per_source: 3,
      query: "What features does the product offer?" });
  });
  it("shares monthly reservations between concurrent sessions even when usage lags", async () => {
    const { client, calls } = fixture({ usage: {
      key: { usage: 999, limit: null },
      account: { current_plan: "Researcher", plan_usage: 999, plan_limit: 1000, paygo_usage: 0, paygo_limit: null },
    } });
    const results = await Promise.allSettled([client.session().search("one", signal()), client.session().search("two", signal())]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(calls.filter((call) => call.url.endsWith("/search"))).toHaveLength(1);
  });
  it.each([
    { current_plan: "Bootstrap", plan_limit: 15000, paygo_limit: 0 },
    { current_plan: "Researcher", plan_limit: 1000, paygo_limit: 100 },
    { current_plan: "Researcher", plan_limit: 1000, paygo_limit: null, plan_usage: 1000 },
  ])("refuses paid access or exhausted free quota: %j", async (account) => {
    const { client, calls } = fixture({ usage: { key: { usage: 0, limit: null }, account: { plan_usage: 0, paygo_usage: 0, ...account } } });
    await expect(client.session().search("test", signal())).rejects.toMatchObject({ reason: "monthly_limit" });
    expect(calls).toHaveLength(1);
  });
  it("fails closed if usage cannot be checked", async () => {
    const { client, calls } = fixture({ status: 401 });
    await expect(client.session().search("test", signal())).rejects.toThrow("usage: HTTP 401");
    expect(calls).toHaveLength(1);
  });
  it("retains uncertain charges and does not retry outside the ledger", async () => {
    const { client, calls } = fixture({ fail: true }); const session = client.session();
    await expect(session.search("test", signal())).rejects.toThrow("uncertain");
    expect(session.creditsReserved).toBe(1);
    expect(calls).toHaveLength(2);
  });
  it("reconciles zero-cost failed extraction with reported usage", async () => {
    const { client } = fixture({ actual: 0 }); const session = client.session();
    await session.extract(["https://vendor.example/pricing"], signal());
    expect(session.creditsReserved).toBe(0);
  });
  it("cancels before issuing any request", async () => {
    const { client, calls } = fixture(); const controller = new AbortController(); controller.abort();
    await expect(client.session().search("test", controller.signal)).rejects.toThrow();
    expect(calls).toHaveLength(0);
  });
});

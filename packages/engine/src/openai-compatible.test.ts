import { describe, expect, it } from "vitest";
import { OpenAICompatibleModel } from "./openai-compatible.js";

/**
 * A fetch that answers on a schedule, and records what got cancelled.
 *
 * Timings are in single-digit milliseconds so the suite stays fast while still
 * exercising real timers -- the thing under test is latency behaviour, and fake
 * timers would test the mock instead.
 */
function scriptedFetch(script: { afterMs: number; reply: string | number }[]) {
  const calls: { aborted: boolean }[] = [];

  const impl = (async (_url: string, init?: RequestInit) => {
    const index = calls.length;
    const step = script[Math.min(index, script.length - 1)]!;
    const record = { aborted: false };
    calls.push(record);

    init?.signal?.addEventListener("abort", () => {
      record.aborted = true;
    });

    return new Promise<Response>((resolve, reject) => {
      const timer = setTimeout(() => {
        if (typeof step.reply === "number") {
          resolve(new Response("", { status: step.reply }));
          return;
        }
        resolve(
          new Response(
            JSON.stringify({ choices: [{ message: { content: step.reply } }] }),
            { status: 200 },
          ),
        );
      }, step.afterMs);

      init?.signal?.addEventListener("abort", () => {
        clearTimeout(timer);
        reject(new DOMException("aborted", "AbortError"));
      });
    });
  }) as unknown as typeof fetch;

  return { impl, calls };
}

const model = (impl: typeof fetch, over: Partial<{ hedgeAfterMs: number; timeoutMs: number; maxAttempts: number }> = {}) =>
  new OpenAICompatibleModel("test-model", "https://example.test/v1", "key", impl, {
    hedgeAfterMs: 30,
    timeoutMs: 400,
    maxAttempts: 3,
    ...over,
  });

const ask = (m: OpenAICompatibleModel) => m.complete({ system: "s", prompt: "p", maxTokens: 16 });

describe("OpenAICompatibleModel", () => {
  it("sends requested structured-output schemas without changing ordinary chat calls", async () => {
    let payload: Record<string, unknown> = {};
    const http = (async (_input, init) => {
      payload = JSON.parse(String(init?.body));
      return Response.json({ choices: [{ message: { content: '{"accepted":[]}' }, finish_reason: "stop" }] });
    }) as typeof fetch;
    const m = model(http);
    await m.complete({ system: "s", prompt: "p", responseSchema: { name: "test_schema", schema: { type: "object" } } });
    expect(payload.response_format).toEqual({ type: "json_schema", json_schema: { name: "test_schema", strict: true, schema: { type: "object" } } });
    await ask(m);
    expect(payload).not.toHaveProperty("response_format");
  });
  it("rejects truncated output rather than treating incomplete evidence as a valid response", async () => {
    let calls = 0;
    const http = (async () => { calls++; return Response.json({ choices: [{ message: { content: '{"findings":[' }, finish_reason: "length" }] }); }) as typeof fetch;
    await expect(ask(model(http))).rejects.toThrow("incomplete model output");
    expect(calls).toBe(1);
  });
  it("reserves Gemini structured-response tokens for JSON instead of hidden reasoning", async () => {
    const bodies: Record<string, unknown>[] = [];
    const http = (async (_input, init) => {
      bodies.push(JSON.parse(String(init?.body)));
      return Response.json({ choices: [{ message: { content: "{}" }, finish_reason: "stop" }] });
    }) as typeof fetch;
    const m = new OpenAICompatibleModel("test", "https://generativelanguage.googleapis.com/v1beta/openai", "fake", http);
    await m.complete({ system: "s", prompt: "p", responseSchema: { name: "test", schema: { type: "object" } } });
    await m.complete({ system: "s", prompt: "p" });
    expect(bodies[0]?.reasoning_effort).toBe("minimal");
    expect(bodies[1]).not.toHaveProperty("reasoning_effort");
  });
  it("cancels in-flight requests and future hedges on external cancellation", async () => {
    const { impl, calls } = scriptedFetch([{ afterMs: 5_000, reply: "never" }]);
    const controller = new AbortController();
    const pending = model(impl).complete({ system: "s", prompt: "p", signal: controller.signal });
    controller.abort(new Error("research ended"));
    await expect(pending).rejects.toThrow("research ended");
    expect(calls).toHaveLength(1);
    expect(calls[0]?.aborted).toBe(true);
  });
  it("returns the answer and sends one request when the provider is quick", async () => {
    const { impl, calls } = scriptedFetch([{ afterMs: 1, reply: "fast" }]);
    expect(await ask(model(impl))).toBe("fast");
    expect(calls).toHaveLength(1);
  });

  /**
   * The measurement this exists for. Eight identical calls to Gemini's free tier
   * came back in 1.0, 44.5, 31.2, 1.6, 28.4, 1.0, 13.8 and 1.1 seconds -- same
   * prompt, same key. Roughly half are quick, so a stalled request is worth
   * abandoning rather than waiting on: a second attempt is usually faster than
   * the first one's remaining tail.
   */
  it("sends a second request when the first one stalls, and takes whichever answers", async () => {
    const { impl, calls } = scriptedFetch([
      { afterMs: 5_000, reply: "the stalled one" },
      { afterMs: 2, reply: "the hedge" },
    ]);
    expect(await ask(model(impl))).toBe("the hedge");
    expect(calls).toHaveLength(2);
  });

  /** A request nobody is waiting for is a socket held open for nothing. */
  it("cancels the attempts it did not use", async () => {
    const { impl, calls } = scriptedFetch([
      { afterMs: 5_000, reply: "the stalled one" },
      { afterMs: 2, reply: "the hedge" },
    ]);
    await ask(model(impl));
    expect(calls[0]?.aborted).toBe(true);
  });

  it("stops at the attempt limit rather than sending requests forever", async () => {
    const { impl, calls } = scriptedFetch([{ afterMs: 5_000, reply: "never" }]);
    await expect(ask(model(impl, { maxAttempts: 2 }))).rejects.toThrow();
    expect(calls).toHaveLength(2);
  });

  it("gives up once the whole call has taken too long", async () => {
    const { impl } = scriptedFetch([{ afterMs: 5_000, reply: "never" }]);
    await expect(ask(model(impl, { timeoutMs: 120 }))).rejects.toThrow(/timed out/i);
  });

  /** A refusal is an answer. Retrying it wastes the budget on the same refusal. */
  it("does not retry a bad status", async () => {
    const { impl, calls } = scriptedFetch([{ afterMs: 1, reply: 400 }]);
    await expect(ask(model(impl))).rejects.toThrow("400");
    expect(calls).toHaveLength(1);
  });

  /**
   * A rate limit or an overloaded model is the provider asking us to come back,
   * which is exactly the case a second attempt is for.
   */
  it("retries a rate limit and an overloaded model straight away", async () => {
    const { impl, calls } = scriptedFetch([
      { afterMs: 1, reply: 429 },
      { afterMs: 1, reply: 503 },
      { afterMs: 1, reply: "third time" },
    ]);
    expect(await ask(model(impl))).toBe("third time");
    expect(calls).toHaveLength(3);
  });

  it("reports the last failure when every attempt is refused", async () => {
    const { impl } = scriptedFetch([{ afterMs: 1, reply: 503 }]);
    await expect(ask(model(impl, { maxAttempts: 2 }))).rejects.toThrow("503");
  });
});

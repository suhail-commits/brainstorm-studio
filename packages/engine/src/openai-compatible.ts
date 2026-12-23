import type { LanguageModel, ModelRequest } from "./model.js";

/**
 * The cheap tier: one client, any provider.
 *
 * Groq, OpenRouter, DeepSeek and Gemini all expose an OpenAI-shaped
 * `/chat/completions` endpoint, so a single implementation covers every free
 * tier worth using and switching providers is three environment variables
 * rather than a code change. That matters more than it sounds: free tiers
 * change their terms and retire models, and this is ~90% of the token spend.
 *
 * Nothing here can reach a verdict. It classifies and quotes; the rubric counts.
 */
export interface ModelLatencyOptions {
  /** Send a second attempt once the one in flight has been quiet this long. */
  hedgeAfterMs: number;
  /** Give up on the whole call after this, however many attempts are open. */
  timeoutMs: number;
  /** Most requests ever in flight for one call. */
  maxAttempts: number;
}

/**
 * Tuned to a measurement, not a guess.
 *
 * Some Gemini free-tier generations can take more than 30 seconds. The shorter
 * timeout was turning valid, slow replies into failed workspace messages. Let
 * one request finish, then hedge only if it is still stalled after 35 seconds;
 * the 50 second ceiling remains below the workspace route's 60 second limit.
 */
const DEFAULTS: ModelLatencyOptions = {
  hedgeAfterMs: 35_000,
  timeoutMs: 50_000,
  maxAttempts: 3,
};

/** The provider asking us to come back, rather than refusing the request. */
const WORTH_RETRYING = new Set([408, 409, 425, 429, 500, 502, 503, 504]);

export class OpenAICompatibleModel implements LanguageModel {
  private readonly limits: ModelLatencyOptions;

  constructor(
    readonly id: string,
    private readonly baseUrl: string,
    private readonly apiKey: string,
    private readonly fetchImpl: typeof fetch = fetch,
    limits: Partial<ModelLatencyOptions> = {},
  ) {
    this.limits = { ...DEFAULTS, ...limits };
  }

  /**
   * One answer, from up to `maxAttempts` requests.
   *
   * Hedging is only sound because these calls are side-effect free and run at
   * `temperature: 0`: the attempts are asking the same question and any of them
   * will do. It is never applied to anything that writes.
   *
   * The losers are cancelled. An abandoned request nobody is waiting for is a
   * socket held open for nothing, and on a serverless function it can outlive
   * the response it was meant to serve.
   */
  async complete(request: ModelRequest): Promise<string> {
    request.signal?.throwIfAborted();
    const { hedgeAfterMs, timeoutMs, maxAttempts } = this.limits;
    const controllers: AbortController[] = [];
    const timers: ReturnType<typeof setTimeout>[] = [];

    const cleanUp = () => {
      for (const t of timers) clearTimeout(t);
      for (const c of controllers) c.abort();
    };

    let externalAbort: (() => void) | undefined;
    try {
      return await new Promise<string>((resolve, reject) => {
        externalAbort = () => reject(request.signal?.reason ?? new Error("model request cancelled"));
        request.signal?.addEventListener("abort", externalAbort, { once: true });
        let open = 0;
        let started = 0;
        let lastError: unknown = null;

        const settleIfSpent = () => {
          if (open === 0 && started >= maxAttempts) {
            reject(
              lastError instanceof Error
                ? lastError
                : new Error(`${this.id}: every attempt failed`),
            );
          }
        };

        const attempt = () => {
          if (request.signal?.aborted) return;
          if (started >= maxAttempts) {
            settleIfSpent();
            return;
          }
          started++;
          open++;

          const controller = new AbortController();
          controllers.push(controller);

          // Hedge: if this attempt is still quiet by then, start another. The
          // timer is cleared by `cleanUp` as soon as any attempt answers.
          if (started < maxAttempts) {
            timers.push(setTimeout(attempt, hedgeAfterMs));
          }

          void this.once(request, request.signal ? AbortSignal.any([request.signal, controller.signal]) : controller.signal)
            .then(resolve)
            .catch((error: unknown) => {
              open--;
              if (controller.signal.aborted) return;
              lastError = error;
              // A refusal is an answer, and retrying earns the same refusal. A
              // rate limit or an overloaded model is the opposite: it is the
              // provider telling us to come back, so come back now rather than
              // waiting out the hedge.
              if (error instanceof RetryableStatus) attempt();
              else if (started >= maxAttempts) settleIfSpent();
              else reject(error);
            });
        };

        timers.push(
          setTimeout(
            () => reject(new Error(`${this.id}: timed out after ${timeoutMs}ms`)),
            timeoutMs,
          ),
        );
        attempt();
      });
    } finally {
      if (externalAbort) request.signal?.removeEventListener("abort", externalAbort);
      cleanUp();
    }
  }

  /** One request. Throws `RetryableStatus` when it is worth asking again. */
  private async once(
    request: ModelRequest,
    signal: AbortSignal,
  ): Promise<string> {
    const response = await this.fetchImpl(`${this.baseUrl.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.id,
        max_tokens: request.maxTokens ?? 2048,
        // Extraction and classification want the same answer every time.
        temperature: 0,
        // Gemini counts reasoning toward max_tokens. Small structured selection
        // responses must not exhaust their budget before emitting the JSON.
        ...(request.responseSchema && new URL(this.baseUrl).hostname === "generativelanguage.googleapis.com"
          ? { reasoning_effort: "minimal" } : {}),
        ...(request.responseSchema ? { response_format: { type: "json_schema", json_schema: {
          name: request.responseSchema.name, strict: true, schema: request.responseSchema.schema,
        } } } : {}),
        messages: [
          { role: "system", content: request.system },
          { role: "user", content: request.prompt },
        ],
      }),
    });

    if (!response.ok) {
      const message = `${this.id}: HTTP ${response.status}`;
      throw WORTH_RETRYING.has(response.status)
        ? new RetryableStatus(message)
        : new Error(message);
    }

    const body = (await response.json()) as {
      choices?: { message?: { content?: string }; finish_reason?: string }[];
    };
    if (body.choices?.[0]?.finish_reason === "length") throw new Error(`${this.id}: incomplete model output`);
    return body.choices?.[0]?.message?.content ?? "";
  }
}

class RetryableStatus extends Error {}

/**
 * Stands in for a provider that was never configured.
 *
 * It throws, which every stage already treats as a degradation: the interview
 * falls back to keywords, extraction yields nothing, prose comes back empty,
 * and the run ends at GO FIND OUT with low confidence. That is the honest
 * outcome for "no model configured" -- visible in the verdict rather than
 * hidden in a crash.
 */
export class UnconfiguredModel implements LanguageModel {
  readonly id = "unconfigured";
  constructor(private readonly which: string) {}
  async complete(): Promise<string> {
    throw new Error(`${this.which}: no provider configured`);
  }
}

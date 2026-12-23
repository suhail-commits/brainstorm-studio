"use client";

/**
 * The run itself: the interview questions, and the stream that carries a
 * validation back. No UI -- that lives in `workspace.tsx`, so the presentation
 * can be rebuilt without touching the thing that talks to the engine.
 */

import type { Dossier, TraceEvent, Validation } from "@brainstorm/shared";
import { useCallback, useRef, useState } from "react";

export type Phase = "idle" | "interview" | "running" | "done";

export interface RunPayload {
  /** True when the server replayed a recorded run instead of gathering live. */
  sample: boolean;
  validation: Validation;
  dossier: Dossier;
}

/**
 * Three questions, each answerable by tapping. The interview is not a form to
 * be endured -- it is where verdict quality is won, because "an app for dog
 * walkers" is not a searchable problem statement and feeding it straight to a
 * model is what every competitor in this category does.
 *
 * Skipping is allowed and lowers confidence rather than blocking the run.
 */
export const QUESTIONS = [
  {
    id: "payer",
    q: "Who actually pays for this?",
    options: ["The end user, per month", "Their employer", "Nobody yet - it's free"],
  },
  {
    id: "alternative",
    q: "What do they do today instead?",
    options: ["Use an existing tool", "A spreadsheet", "Nothing - they just put up with it"],
  },
  {
    id: "inaction",
    q: "What happens if they never solve it?",
    options: ["They keep paying for something they dislike", "They lose money", "Not much"],
  },
] as const;

/**
 * Reads the run as it happens.
 *
 * The stream carries named frames: `trace` for each TraceEvent, one `result`
 * with the verdict and its evidence, and `failed` if something outside the
 * engine broke. The engine itself degrades rather than throwing, so `failed`
 * should be rare -- but a stream that can end without saying anything would
 * leave the page spinning forever.
 */
export function useTraceStream() {
  const [events, setEvents] = useState<TraceEvent[]>([]);
  const [payload, setPayload] = useState<RunPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);

  const start = useCallback(
    async (
      body: { ideaText: string; answers: Record<string, string> },
      onDone: () => void,
    ): Promise<void> => {
      setEvents([]);
      setPayload(null);
      setError(null);
      abort.current?.abort();
      const controller = new AbortController();
      abort.current = controller;

      try {
        const res = await fetch("/api/validate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal: controller.signal,
        });
        if (!res.body) throw new Error("no response body");

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const chunks = buffer.split("\n\n");
          buffer = chunks.pop() ?? "";

          for (const chunk of chunks) {
            const name = chunk.match(/^event: (\w+)/)?.[1];
            const line = chunk.split("\n").find((l) => l.startsWith("data: "));
            if (!name || !line) continue;

            const data = JSON.parse(line.slice(6)) as Record<string, unknown>;

            if (name === "trace") {
              const raw = data as unknown as TraceEvent & { at: string };
              setEvents((prev) => [...prev, { ...raw, at: new Date(raw.at) } as TraceEvent]);
            } else if (name === "result") {
              setPayload(data as unknown as RunPayload);
            } else if (name === "failed") {
              setError(String(data.message ?? "the run failed"));
            }
          }
        }
      } catch (e) {
        if ((e as Error).name !== "AbortError") {
          setError(e instanceof Error ? e.message : "the run failed");
        }
      }

      onDone();
    },
    [],
  );

  const stop = useCallback(() => abort.current?.abort(), []);
  return { events, payload, error, start, stop };
}

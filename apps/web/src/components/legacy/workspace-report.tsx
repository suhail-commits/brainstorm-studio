"use client";

import type { Scores, TraceEvent, Validation } from "@brainstorm/shared";
import { SOURCE_LABEL, VERDICT_STYLE } from "@/lib/verdict";
import { readSources, readStages } from "@/lib/workspace/pipeline-graph";
import { type Phase, QUESTIONS } from "./validator";

/**
 * The report panel.
 *
 * The canvas shows the shape of the run; this says what it found, in the order
 * it found it. It is the primary interface -- the idea is typed here, the
 * interview is answered here, and the findings arrive here -- so the canvas can
 * stay wordless.
 *
 * The lines are the engine's own trace, unedited. That is deliberate: the
 * engine already writes them for a person ("6 competitors found: Rover, Wag",
 * "121 results ignored - did not mention the product they were fetched for"),
 * and rewriting them in the browser would put a second author between the run
 * and the reader, with nothing to check the second author against.
 */

const EXAMPLES = [
  "An app for dog walkers",
  "A tool that chases unpaid invoices",
  "A marketplace for local manufacturers",
] as const;

/**
 * The four signals the rubric scores, read off the result.
 *
 * They belong here rather than on the canvas: none of them has a value until
 * the run finishes, so on the canvas they were four labels reading "-" through
 * the entire part of the experience a person actually watches.
 */
function readSignals(s: Scores): { label: string; value: string }[] {
  return [
    { label: "Complaints, of all talk", value: `${Math.round(s.complaintRatio * 100)}%` },
    { label: "Recent deaths", value: String(s.recentDemandSideDeaths) },
    { label: "Market trajectory", value: s.trajectory.toFixed(2) },
    { label: "Feasibility", value: `${Math.round(s.feasibility)}/100` },
  ];
}

function Eyebrow({ children }: { children: React.ReactNode }) {
  return <p className="text-[12px] text-[var(--color-ink-faint)]">{children}</p>;
}

/* ----------------------------------------------------------------- the ask */

function Ask({
  idea,
  setIdea,
  onSubmit,
}: {
  idea: string;
  setIdea: (v: string) => void;
  onSubmit: () => void;
}) {
  return (
    <div className="flex h-full flex-col justify-center gap-7 px-7 py-10">
      <div>
        <h1 className="text-[clamp(1.5rem,2.2vw,1.9rem)] leading-tight text-balance">
          What are you thinking of building?
        </h1>
        <p className="mt-3 max-w-[40ch] text-[15px] leading-relaxed text-[var(--color-ink-soft)]">
          It reads what people have written about that market and tells you whether the idea
          works. Every claim links to the page it came from.
        </p>
      </div>

      <div>
        <textarea
          value={idea}
          onChange={(e) => setIdea(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) onSubmit();
          }}
          rows={3}
          placeholder="An app for dog walkers"
          className="w-full resize-none rounded-[16px] border border-[var(--color-rule)] bg-[var(--color-glass)] px-4 py-3.5 text-[16px] leading-relaxed placeholder:text-[var(--color-ink-ghost)] focus:border-[var(--color-sage-mid)] focus:outline-none"
        />
        <button
          type="button"
          onClick={onSubmit}
          disabled={!idea.trim()}
          className="mt-3 w-full rounded-[14px] bg-[var(--color-ink)] py-3 text-[15px] font-medium text-[var(--color-paper)] transition enabled:hover:opacity-90 disabled:opacity-30"
        >
          Check it
        </button>
      </div>

      <div>
        <Eyebrow>Or try one</Eyebrow>
        <div className="mt-2.5 flex flex-col items-start gap-1.5">
          {EXAMPLES.map((example) => (
            <button
              key={example}
              type="button"
              onClick={() => setIdea(example)}
              className="text-left text-[14px] text-[var(--color-ink-soft)] underline decoration-[var(--color-sage-light)] underline-offset-4 transition-colors hover:text-[var(--color-ink)]"
            >
              {example}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------- the interview */

function Interview({
  answers,
  setAnswers,
  onBegin,
}: {
  answers: Record<string, string>;
  setAnswers: (next: Record<string, string>) => void;
  onBegin: () => void;
}) {
  return (
    <div className="flex h-full flex-col gap-6 overflow-y-auto px-7 py-10">
      <div>
        <Eyebrow>Three questions</Eyebrow>
        <p className="mt-2 max-w-[38ch] text-[15px] leading-relaxed text-[var(--color-ink-soft)]">
          These decide what gets searched. Skip any of them and the answer comes back less
          certain, not blocked.
        </p>
      </div>

      {QUESTIONS.map((question) => (
        <fieldset key={question.id}>
          <legend className="text-[15px] font-medium">{question.q}</legend>
          <div className="mt-2.5 flex flex-col gap-1.5">
            {question.options.map((option) => {
              const picked = answers[question.id] === option;
              return (
                <button
                  key={option}
                  type="button"
                  aria-pressed={picked}
                  onClick={() => setAnswers({ ...answers, [question.id]: option })}
                  className="rounded-[14px] border px-3.5 py-2.5 text-left text-[14px] leading-snug transition-colors"
                  style={{
                    borderColor: picked ? "var(--color-sage)" : "var(--color-rule)",
                    color: picked ? "var(--color-ink)" : "var(--color-ink-soft)",
                    background: picked ? "var(--color-sage-mist)" : "transparent",
                  }}
                >
                  {option}
                </button>
              );
            })}
          </div>
        </fieldset>
      ))}

      <button
        type="button"
        onClick={onBegin}
        className="mt-auto w-full shrink-0 rounded-[14px] bg-[var(--color-ink)] py-3 text-[15px] font-medium text-[var(--color-paper)] transition hover:opacity-90"
      >
        Start the run
      </button>
    </div>
  );
}

/* ------------------------------------------------------------- the live feed */

/** One source, while the run is open. The only cards on the screen. */
function SourceCard({
  label,
  state,
  detail,
}: {
  label: string;
  state: string;
  detail: string;
}) {
  const tone =
    state === "done"
      ? "var(--color-sage)"
      : state === "running"
        ? "var(--color-findout)"
        : state === "degraded"
          ? "var(--color-dont)"
          : "var(--color-ink-ghost)";

  return (
    <div className="rounded-[14px] border border-[var(--color-rule)] bg-[var(--color-glass)] px-3.5 py-2.5">
      <div className="flex items-center gap-2">
        <span
          className={`size-1.5 shrink-0 rounded-full ${state === "running" ? "animate-pulse-dot" : ""}`}
          style={{ background: tone }}
        />
        <span className="text-[13px] font-medium">{label}</span>
        <span className="ml-auto font-mono text-[11px] text-[var(--color-ink-faint)]">
          {detail}
        </span>
      </div>
    </div>
  );
}

function Feed({ events }: { events: TraceEvent[] }) {
  const stages = readStages(events);
  const sources = readSources(events);
  const started = stages.filter((s) => s.state !== "waiting");
  const gathering = sources.some((s) => s.waves > 0);

  return (
    <div className="flex h-full flex-col gap-6 overflow-y-auto px-7 py-10">
      <Eyebrow>Working</Eyebrow>

      {gathering ? (
        <div className="flex flex-col gap-2">
          {sources.map((source) => (
            <SourceCard
              key={source.id}
              label={SOURCE_LABEL[source.id] ?? source.id}
              state={source.state}
              detail={
                source.waves === 0
                  ? "waiting"
                  : source.state === "waiting"
                    ? "not configured"
                    : source.state === "degraded"
                      ? "no answer"
                      : `${source.items} results`
              }
            />
          ))}
        </div>
      ) : null}

      <div className="flex flex-col gap-5">
        {started.map((stage) => (
          <div key={stage.id}>
            <div className="flex items-baseline gap-2">
              <span
                className={`size-1.5 shrink-0 translate-y-[-1px] rounded-full ${stage.state === "running" ? "animate-pulse-dot" : ""}`}
                style={{
                  background:
                    stage.state === "degraded"
                      ? "var(--color-dont)"
                      : stage.state === "running"
                        ? "var(--color-findout)"
                        : "var(--color-sage)",
                }}
              />
              <span className="text-[14px] font-medium">{stage.label}</span>
              {stage.ms !== null ? (
                <span className="ml-auto font-mono text-[11px] text-[var(--color-ink-faint)]">
                  {(stage.ms / 1000).toFixed(1)}s
                </span>
              ) : null}
            </div>
            {stage.lines.map((line, i) => (
              <p
                key={`${stage.id}-${i}`}
                className="animate-trace-in mt-1.5 pl-3.5 text-[14px] leading-relaxed text-[var(--color-ink-soft)]"
              >
                {line}
              </p>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- the result */

function Result({
  validation,
  rows,
  products,
  onRead,
  onReset,
}: {
  validation: Validation;
  rows: number;
  products: number;
  onRead: () => void;
  onReset: () => void;
}) {
  const style = VERDICT_STYLE[validation.verdict];
  return (
    <div className="flex h-full flex-col gap-6 overflow-y-auto px-7 py-10">
      <div>
        <Eyebrow>The answer</Eyebrow>
        <p className={`mt-2 text-[clamp(1.6rem,2.4vw,2.1rem)] leading-tight ${style.textClass}`}>
          {style.label}
        </p>
        <p className="mt-3 max-w-[40ch] text-[15px] leading-relaxed text-[var(--color-ink-soft)]">
          {style.gloss}
        </p>
      </div>

      {validation.redirect ? (
        <div className="rounded-[16px] border border-[var(--color-rule)] bg-[var(--color-glass)] px-4 py-3.5">
          <Eyebrow>Where the opening is</Eyebrow>
          <p className="mt-1.5 text-[15px] leading-snug">{validation.redirect.theme}</p>
          <p className="mt-2 font-mono text-[11px] text-[var(--color-ink-faint)]">
            {validation.redirect.strength} &middot; {validation.redirect.evidenceIds.length} sources
          </p>
        </div>
      ) : null}

      <div>
        <Eyebrow>The four signals it scored</Eyebrow>
        <dl className="mt-2.5 flex flex-col">
          {readSignals(validation.scores).map((signal) => (
            <div
              key={signal.label}
              className="flex items-baseline justify-between border-b border-[var(--color-rule)] py-2 last:border-b-0"
            >
              <dt className="text-[14px] text-[var(--color-ink-soft)]">{signal.label}</dt>
              <dd className="font-mono text-[13px] tabular-nums">{signal.value}</dd>
            </div>
          ))}
        </dl>
      </div>

      <dl className="flex flex-col gap-2 font-mono text-[12px] text-[var(--color-ink-soft)]">
        <div className="flex justify-between">
          <dt>Evidence</dt>
          <dd>{rows} rows</dd>
        </div>
        <div className="flex justify-between">
          <dt>Products</dt>
          <dd>{products}</dd>
        </div>
        <div className="flex justify-between">
          <dt>Sources returned</dt>
          <dd>
            {validation.confidence.adaptersReturned}/{validation.confidence.adaptersAttempted}
          </dd>
        </div>
        <div className="flex justify-between">
          <dt>Decided by</dt>
          <dd>rule {validation.firedRule}</dd>
        </div>
      </dl>

      <div className="mt-auto flex shrink-0 flex-col gap-2">
        <button
          type="button"
          onClick={onRead}
          className="w-full rounded-[14px] bg-[var(--color-ink)] py-3 text-[15px] font-medium text-[var(--color-paper)] transition hover:opacity-90"
        >
          Read the findings
        </button>
        <button
          type="button"
          onClick={onReset}
          className="w-full py-2 text-[14px] text-[var(--color-ink-soft)] transition-colors hover:text-[var(--color-ink)]"
        >
          Check another idea
        </button>
      </div>
    </div>
  );
}

/* --------------------------------------------------------------------- shell */

export function WorkspaceReport(props: {
  phase: Phase;
  idea: string;
  setIdea: (v: string) => void;
  answers: Record<string, string>;
  setAnswers: (next: Record<string, string>) => void;
  events: TraceEvent[];
  validation: Validation | null;
  rows: number;
  products: number;
  error: string | null;
  onAsked: () => void;
  onBegin: () => void;
  onRead: () => void;
  onReset: () => void;
}) {
  if (props.phase === "idle") {
    return <Ask idea={props.idea} setIdea={props.setIdea} onSubmit={props.onAsked} />;
  }

  if (props.phase === "interview") {
    return (
      <Interview
        answers={props.answers}
        setAnswers={props.setAnswers}
        onBegin={props.onBegin}
      />
    );
  }

  if (props.phase === "running") return <Feed events={props.events} />;

  if (props.validation) {
    return (
      <Result
        validation={props.validation}
        rows={props.rows}
        products={props.products}
        onRead={props.onRead}
        onReset={props.onReset}
      />
    );
  }

  return (
    <div className="flex h-full flex-col justify-center gap-4 px-7 py-10">
      <Eyebrow>No verdict</Eyebrow>
      <p className="text-[17px] leading-snug text-[var(--color-dont)]">
        The run stopped before it reached one{props.error ? `: ${props.error}` : "."}
      </p>
      <button
        type="button"
        onClick={props.onReset}
        className="mt-2 self-start rounded-[14px] bg-[var(--color-ink)] px-5 py-2.5 text-[15px] font-medium text-[var(--color-paper)] transition hover:opacity-90"
      >
        Try again
      </button>
    </div>
  );
}

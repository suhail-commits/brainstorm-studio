"use client";
import Link from "next/link";
import { useState } from "react";
import { MarketMatch, SampleBadge } from "../verdict/chrome";
import { ResearchSummary } from "../studio/research-summary";
import { evidenceById, parseProse, SOURCE_LABEL, STRENGTH_LABEL, VERDICT_STYLE } from "@/lib/verdict";
import type { Dossier, Evidence, Validation } from "@brainstorm/shared";
const LABEL = "text-[12px] tracking-[0.08em] text-[var(--color-ink-faint)] uppercase";
function Quote({ row }: { row: Evidence }) {
  const [open, setOpen] = useState(false);
  const quote = (row as { quote?: string }).quote ?? "";
  const url = (row as { url?: string }).url;

  return (
    <li className="border-t border-[var(--color-rule)] first:border-t-0">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="group flex w-full items-baseline gap-4 py-4 text-left"
      >
        <span
          className={`mt-2 size-1.5 shrink-0 rounded-full transition-colors ${open ? "bg-[var(--color-sage)]" : "bg-[var(--color-sage-light)]"}`}
        />
        <span
          className={`min-w-0 flex-1 text-[17px] leading-snug transition-colors group-hover:text-[var(--color-ink)] ${open ? "" : "truncate"}`}
        >
          &ldquo;{quote}&rdquo;
        </span>
        <span className="shrink-0 font-mono text-[12px] text-[var(--color-ink-ghost)]">
          {SOURCE_LABEL[row.source] ?? row.source}
        </span>
      </button>
      {open && url ? (
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          className="mb-4 ml-[1.625rem] inline-block font-mono text-[12px] text-[var(--color-sage)] underline decoration-dotted underline-offset-4"
        >
          {url}
        </a>
      ) : null}
    </li>
  );
}

export function WorkspaceFindings({
  payload,
  match,
  onReset,
}: {
  payload: { sample: boolean; validation: Validation; dossier: Dossier };
  match: { type: string; name?: string; similarity?: number; fresh?: boolean } | undefined;
  onReset: () => void;
}) {
  const { validation, dossier } = payload;
  const style = VERDICT_STYLE[validation.verdict];
  const redirect = validation.redirect;
  const byId = evidenceById(dossier.evidence);
  const segments = parseProse(validation.prose, new Set(validation.citedEvidenceIds));
  const factsFirst = validation.verdict === "GO_FIND_OUT" || !segments.length;

  const complaints = dossier.evidence.filter((e) => e.kind === "complaint");
  const hasCustomerAccounts = dossier.evidence.some((e) => e.kind === "complaint" || e.kind === "praise");
  const pct = Math.round(validation.scores.complaintRatio * 100);
  const cited = validation.citedEvidenceIds
    .map((id) => byId.get(id))
    .filter((e): e is Evidence => Boolean(e))
    .filter((e) => e.kind === "complaint" || e.kind === "praise")
    .slice(0, 4);

  return (
    <div className="max-w-[56rem] space-y-24">
      {payload.sample || match?.type === "market_matched" ? (
        <div className="space-y-4">
          {payload.sample ? <SampleBadge /> : null}
          {match?.type === "market_matched" && match.name ? (
            <MarketMatch
              name={match.name}
              similarity={match.similarity ?? 0}
              fresh={Boolean(match.fresh)}
              onReject={onReset}
            />
          ) : null}
        </div>
      ) : null}

      {/* 1 -- the ruling, and nothing beside it */}
      <section id="ruling" className="scroll-mt-24">
        <p className={LABEL}>Reality check</p>
        <p
          className="mt-6 max-w-[16ch] text-[clamp(3rem,5.4vw,4.5rem)] leading-[1.02] font-medium tracking-[-0.03em] text-balance"
          style={{ color: style.textClass ? undefined : undefined }}
        >
          {style.label}
        </p>
        <p className="mt-7 max-w-[48ch] text-[clamp(1.125rem,1.5vw,1.375rem)] leading-snug text-pretty text-[var(--color-ink-soft)]">
          {style.gloss}
        </p>

        <dl className="mt-12 flex flex-wrap gap-x-14 gap-y-6 border-t border-[var(--color-rule)] pt-8">
          {[
            [hasCustomerAccounts ? `${pct}%` : "Unknown", "of what is said is a complaint"],
            [String(dossier.competitors.length), "alternatives identified"],
            [String(complaints.length), "complaints read"],
          ].map(([figure, caption]) => (
            <div key={caption}>
              <dt className="text-[clamp(2rem,3vw,2.75rem)] leading-none font-medium tabular-nums">
                {figure}
              </dt>
              <dd className="mt-2 max-w-[22ch] text-[14px] text-[var(--color-ink-soft)]">
                {caption}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      {factsFirst ? <ResearchSummary report={dossier.research} /> : null}

      {/* 2 -- why */}
      {segments.length ? <section className="scroll-mt-24">
        <p className={LABEL}>Why</p>
        <p className="mt-6 max-w-[62ch] text-[clamp(1.0625rem,1.35vw,1.25rem)] leading-relaxed text-pretty">
          {segments.map((segment, i) =>
            segment.kind === "text" ? (
              <span key={i}>{segment.text}</span>
            ) : (
              <a
                key={i}
                href={`#${segment.evidenceId}`}
                className="mx-0.5 font-mono text-[0.7em] text-[var(--color-sage)] align-super"
              >
                {segment.index}
              </a>
            ),
          )}
        </p>
      </section> : null}

      {/* 3 -- what already exists */}
      {dossier.competitors.length ? <section id="competition" className="scroll-mt-24">
        <p className={LABEL}>Competition</p>
        <ul className="mt-6">
          {dossier.competitors.map((competitor) => (
            <li
              key={competitor.id}
              className="flex flex-wrap items-baseline gap-x-4 gap-y-1 border-b border-[var(--color-rule)] py-4"
            >
              <span className="text-[clamp(1.25rem,1.8vw,1.625rem)] font-medium">
                {competitor.name}
              </span>
              <span className="font-mono text-[13px] text-[var(--color-ink-faint)]">
                {competitor.domain}
              </span>
              {competitor.pricing ? (
                <span className="ml-auto text-[14px] text-[var(--color-ink-soft)]">
                  {competitor.pricing}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      </section> : null}

      {/* 4 -- what people actually said; one line each until asked */}
      {cited.length ? <section id="voice" className="scroll-mt-24">
        <p className={LABEL}>Customer voice</p>
        <p className="mt-4 text-[14px] text-[var(--color-ink-faint)]">
          The strongest {cited.length}. Click any line to open its source.
        </p>
        <ul className="mt-6">
          {cited.map((row) => (
            <Quote key={row.id} row={row} />
          ))}
        </ul>
      </section> : null}

      {!factsFirst ? <ResearchSummary report={dossier.research} /> : null}

      {/* 5 and 6 -- the payoff */}
      {redirect ? (
        <>
          <section id="gap" className="scroll-mt-24">
            <p className={LABEL}>The gap</p>
            <p className="mt-6 max-w-[20ch] text-[clamp(2.25rem,4vw,3.5rem)] leading-[1.06] font-medium tracking-[-0.025em] text-balance">
              {redirect.theme}
            </p>
            <p className="mt-7 max-w-[58ch] text-[clamp(1.0625rem,1.35vw,1.25rem)] leading-relaxed text-[var(--color-ink-soft)]">
              {redirect.basis}
            </p>
          </section>

          <section
            id="opportunity"
            className="scroll-mt-24 border-t-2 border-[var(--color-sage)] pt-10"
          >
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <p className={LABEL}>The opportunity</p>
              <span className="text-[12px] text-[var(--color-ink-soft)]">
                {STRENGTH_LABEL[redirect.strength].label}
              </span>
            </div>
            <p className="mt-6 max-w-[24ch] text-[clamp(2rem,3.4vw,3rem)] leading-[1.08] font-medium text-balance">
              Build against {redirect.theme}.
            </p>
            <p className="mt-6 max-w-[56ch] text-[17px] leading-relaxed text-[var(--color-ink-soft)]">
              {STRENGTH_LABEL[redirect.strength].note}
            </p>
          </section>
        </>
      ) : null}

      <div className="flex flex-wrap items-center gap-x-6 gap-y-4 border-t border-[var(--color-rule)] pt-10">
        <button
          type="button"
          onClick={onReset}
          className="py-2 text-[15px] font-medium underline decoration-[var(--color-rule)] underline-offset-4 transition hover:decoration-current"
        >
          Check another idea
        </button>
        <Link
          href={`/v/${validation.id}`}
          className="text-[15px] text-[var(--color-ink-soft)] underline decoration-dotted underline-offset-4 transition-colors hover:text-[var(--color-ink)]"
        >
          Share this verdict
        </Link>
      </div>
    </div>
  );
}



import type { ResearchReport, ResearchFinding } from "@brainstorm/shared";

const AREAS = ["competition", "customers", "money", "practicality", "market"] as const;
const LABEL = { competition: "Competition", customers: "Customers", money: "Money and funding", practicality: "Making it work", market: "Market size and trends" };
export function researchSourceLabel(finding: Pick<ResearchFinding, "sourceRole" | "url">): string {
  const host = new URL(finding.url).hostname.replace(/^www\./, "");
  return ({ primary: `Original source · ${host}`, customer: `Firsthand account · ${host}`,
    secondary: `Reported by ${host}`, unknown: `Source type unclear · ${host}` })[finding.sourceRole];
}

/** The same record appears in the live result and its saved permalink. */
export function ResearchSummary({ report, inProgress = false }: { report?: ResearchReport; inProgress?: boolean }) {
  if (!report) return null;
  return (
    <section className="space-y-6 border-t border-[var(--color-rule)] pt-8" aria-label="Research findings and gaps">
      <div>
        <h2 className="text-xl font-medium">What we checked</h2>
        <p className="mt-2 text-sm text-[var(--color-ink-soft)]">
          Research from {new Date(report.asOf).toLocaleDateString("en-GB")}
        </p>
        <p className="mt-1 text-sm text-[var(--color-ink-soft)]">{inProgress ? "Research is still running. These findings do not yet cover all the questions." : ({ complete: "Checks completed.", no_progress: "Further searches did not add useful evidence.", credit_limit: report.findings.length ? "Research finished with some questions still open." : "We could not verify enough evidence. The questions below remain open.", monthly_limit: "Research is temporarily unavailable. Any checked findings are saved.", time_limit: "Research ended before all questions could be checked.", cancelled: "Research stopped at your request.", source_error: "Some sources or reading steps were unavailable. Any checked findings are saved." })[report.stopReason]}</p>
      </div>
      {AREAS.map((area) => (
        <div key={area} className="space-y-4">
          <h3 className="text-lg font-medium">{LABEL[area]}</h3>
          {report.questions.filter((question) => question.area === area).map((question) => (
            <div key={question.id} className="space-y-2">
              <p className="text-sm">{question.question} <span className="text-[var(--color-ink-soft)]">— {question.status.replaceAll("_", " ")}</span></p>
              {question.findingIds.map((id) => report.findings.find((finding) => finding.id === id)).filter((finding) => !!finding).map((finding) => (
                <blockquote key={finding.id} className="border-l-2 border-[var(--color-rule)] pl-4 text-sm leading-relaxed">
                  <p>“{finding.quote}”</p>
                  <a href={finding.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">
                    {researchSourceLabel(finding)}
                  </a>
                  {finding.kind === "valuation" ? <p className="text-[var(--color-ink-soft)]">Reported valuation{finding.reportedDate ? ` as of ${finding.reportedDate}` : "; date unverified"}. Current value unknown.</p> : null}
                </blockquote>
              ))}
              {!["answered", "mixed"].includes(question.status) ? <p className="text-sm text-[var(--color-ink-soft)]">Still open: {question.question}</p> : null}
            </div>
          ))}
        </div>
      ))}
      <p className="text-sm text-[var(--color-ink-soft)]">These are sourced observations, not proof of a whole market. Funding and valuation are separate; missing disclosures are unknown. Reported rounds may overlap, so no funding total is inferred.</p>
      {report.errors.length ? <p className="text-sm text-[var(--color-ink-soft)]">Some sources or reading steps failed. Gaps above include those failures.</p> : null}
    </section>
  );
}

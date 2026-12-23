import type { ResearchFinding, ResearchQuestion } from "@brainstorm/shared";
import { researchSourceLabel } from "./research-summary";
import "./evidence-details.css";

const date = (value?: string | Date) => value ? new Date(value).toLocaleDateString("en-GB") : "Unknown";
export function FindingEvidence({ finding }: { finding: ResearchFinding }) {
  return <div className="source-evidence">
    <p className="source-evidence-kind">{finding.kind.replaceAll("_", " ")}{finding.company ? ` · ${finding.company}` : ""}</p>
    {finding.collectionMethod === "world_bank" ? <p className="source-evidence-note">Structured data from World Bank. Country context, not product-market size.</p>
      : finding.kind === "market_context" ? <p className="source-evidence-note">Context only. This does not measure the specific product market.</p> : null}
    <blockquote>{finding.quote}</blockquote>
    {finding.amount ? <p>Reported amount: {finding.amount}{finding.currency ? ` ${finding.currency}` : ""}</p> : null}
    {finding.investors?.length ? <p>Investors: {finding.investors.join(", ")}</p> : null}
    {finding.kind === "valuation" ? <p className="source-evidence-note">Historical reported valuation; current value is unknown.</p> : null}
    <a href={finding.url} target="_blank" rel="noopener noreferrer">{researchSourceLabel(finding)} · Read full source ↗</a>
    {finding.title ? <p>{finding.title}</p> : null}
    <small>Published: {date(finding.publishedAt)} · Read: {date(finding.retrievedAt)}</small>
    {finding.reportedDate ? <small>Event date: {finding.reportedDate}</small> : null}
    {finding.geography || finding.measurementDate ? <small>Scope: {finding.geography || "Unknown"} · Measurement period: {finding.measurementDate || "Unknown"}</small> : null}
    {finding.sourceRole === "customer" ? <small>Firsthand account; identity and market-wide representativeness are unverified.</small> : null}
    {finding.supportingSources?.length ? <div className="source-evidence-related"><p>Additional coverage of the same claim</p>
      {finding.supportingSources.map((source) => <div key={source.url}><p>{researchSourceLabel(source)}</p>
        <blockquote>{source.quote}</blockquote><a href={source.url} target="_blank" rel="noopener noreferrer">Read supporting source ↗</a>
        <small>Published: {date(source.publishedAt)}</small>
      </div>)}<small>Repeated coverage is not necessarily independent confirmation.</small>
    </div> : null}
  </div>;
}

const STATUS = { answered: "Supporting evidence found", partial: "Partial evidence", unknown: "Not found", unchecked: "Not checked", retrieval_failed: "Sources unavailable" };
export function EvidenceCoverage({ questions }: { questions: ResearchQuestion[] }) {
  const checks = questions.flatMap((question) => question.coverage ?? []);
  return checks.length ? <div className="source-coverage"><h4>Evidence and gaps</h4>{checks.map((check, index) => <div key={`${check.id}-${index}`}>
    <p>{check.question}</p><small>{STATUS[check.status]}</small>{check.gap ? <p className="source-evidence-note">{check.gap}</p> : null}
  </div>)}</div> : null;
}

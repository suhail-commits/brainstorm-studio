import type { ResearchFinding, ResearchQuestion } from "@brainstorm/shared";
import { EvidenceCoverage, FindingEvidence } from "./evidence-details";

export function ResearchTopicDetails({ summary, isExcerpt, findings, questions, onDiscussFinding, onDiscussTopic }: {
  summary: string; isExcerpt: boolean; findings: ResearchFinding[]; questions: ResearchQuestion[];
  onDiscussFinding: (finding: ResearchFinding) => void; onDiscussTopic: () => void;
}) {
  const open = questions.filter((question) => !["answered", "mixed"].includes(question.status));
  return <div className="studio-topic-details">
    <section><h3>{isExcerpt ? "Source excerpt" : "Overview"}</h3><p className="studio-topic-summary">{summary}</p></section>
    <section><h3>Findings <span>({findings.length})</span></h3>
      {findings.length ? findings.map((finding) => <article key={finding.id} className="studio-finding">
        <FindingEvidence finding={finding} />
        <button type="button" className="studio-text-button" onClick={() => onDiscussFinding(finding)}>Discuss this finding →</button>
      </article>) : <p className="studio-muted">No checked findings yet.</p>}
    </section>
    <EvidenceCoverage questions={questions} />
    {open.length ? <section className="studio-topic-open"><h3>Still to check</h3>{open.map((question) => <p key={question.id}>{question.question}</p>)}</section> : null}
    <button type="button" className="studio-secondary-button" onClick={onDiscussTopic}>Discuss this topic</button>
  </div>;
}

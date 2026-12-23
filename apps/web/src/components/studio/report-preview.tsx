"use client";
import { useEffect, useState } from "react";
import { CARD_LABEL, WorkspaceSnapshot, groupResearch, type WorkspaceRun, type WorkspaceState } from "@brainstorm/shared";
import { VERDICT_STYLE } from "@/lib/verdict";
import { researchSourceLabel } from "./research-summary";
import { EvidenceCoverage, FindingEvidence } from "./evidence-details";
import "./report-preview.css";

export function ReportDocument({ workspace, run }: { workspace: WorkspaceState; run: WorkspaceRun }) {
  const report = run.result?.dossier.research ?? run.progress;
  const groups = groupResearch(report), validation = run.result?.validation;
  const obstacles = run.mapInsights?.filter((item) => item.kind !== "finding") ?? [];
  const open = report?.questions.filter((question) => !["answered", "mixed"].includes(question.status)) ?? [];
  return <article className="report-document">
    <header className="report-cover"><p className="report-brand">BRAINSTORM STUDIO</p><p className="report-eyebrow">IDEA RESEARCH · VERSION {run.revision}</p>
      <h1>{workspace.title}</h1><p className="report-lead">{run.idea.description || "Idea details unavailable."}</p>
      <p className="report-meta">Research started {new Date(run.createdAt).toLocaleDateString("en-GB", { dateStyle: "long" })} · {run.mode === "focused" ? "Focused follow-up" : "Full research"}</p>
      {workspace.revision !== run.revision ? <p className="report-notice">This research is for an earlier version of your idea. The updated idea has not been checked in this report.</p> : null}
      {run.status !== "complete" ? <p className="report-notice">Research {run.status === "running" || run.status === "queued" || run.status === "waiting" ? "is still in progress" : "finished with gaps"}. Available findings are shown below.</p> : null}
    </header>
    <section className="report-section"><p className="report-eyebrow">01 / THE IDEA</p><h2>What you’re exploring</h2>
      <dl className="report-idea">{Object.entries(CARD_LABEL).map(([key, label]) => {
        const value = run.idea[key as keyof typeof run.idea];
        return value ? <div key={key}><dt>{label}</dt><dd>{value}</dd></div> : null;
      })}</dl>
    </section>
    <section className="report-section"><p className="report-eyebrow">02 / RESEARCH</p><h2>What we found</h2>
      {groups.map((group) => {
        const summary = run.topicSummaryState?.summaries.find((item) => item.topic === group.id);
        return <section className="report-topic" key={group.id}><h3>{group.label}</h3>
          {summary ? <p className="report-summary">{summary.text}</p> : group.findings.length ? <p className="report-muted">Saved source excerpts are shown below.</p> : <p className="report-muted">Unknown — no verified findings yet.</p>}
          {group.findings.map((finding) => <div className="report-quote" key={finding.id}><FindingEvidence finding={finding} /></div>)}
          <EvidenceCoverage questions={group.questions} />
        </section>;
      })}
    </section>
    <section className="report-section"><p className="report-eyebrow">03 / OBSTACLES</p><h2>Blockers and concerns</h2>
      {obstacles.length ? obstacles.map((insight) => {
        const resolution = workspace.insightResolutions?.[`${run.id}:${insight.id}`];
        return <div className="report-obstacle" key={insight.id}><p className="report-eyebrow">{resolution ? "ADDRESSED BY YOU" : insight.kind === "blocker" ? "BLOCKER" : "NEEDS CHECKING · UNVERIFIED"}</p>
          <h3>{insight.title}</h3><p>{insight.explanation}</p>{insight.nextCheck ? <p><strong>Next check:</strong> {insight.nextCheck}</p> : null}
          {resolution ? <p><strong>Your explanation:</strong> {resolution.explanation} <span className="report-muted">Research has not verified this solution.</span></p> : null}
          {insight.findingIds.map((id) => report?.findings.find((finding) => finding.id === id)).filter((finding) => !!finding).map((finding) => <p key={finding.id}><a href={finding.url}>{researchSourceLabel(finding)} · {finding.url}</a></p>)}
        </div>;
      }) : <p className="report-muted">No verified blockers or saved concerns are available for this run.</p>}
    </section>
    <section className="report-section"><p className="report-eyebrow">04 / OPEN QUESTIONS</p><h2>What still needs checking</h2>
      {open.length ? <ul>{open.map((question) => <li key={question.id}>{question.question} <span className="report-muted">({question.status.replaceAll("_", " ")})</span></li>)}</ul>
        : <p className="report-muted">{report ? "No open questions recorded." : "Research information is unavailable."}</p>}
    </section>
    <section className="report-section"><p className="report-eyebrow">05 / CONCLUSION</p><h2>{validation ? VERDICT_STYLE[validation.verdict].label : "No conclusion yet"}</h2>
      {validation ? <><p>{VERDICT_STYLE[validation.verdict].gloss}</p>{validation.prose ? <p>{validation.prose}</p> : null}
        <p className="report-muted">Confidence: {validation.confidence.band}</p>
        {run.result?.dossier.evidence.filter((item) => validation.citedEvidenceIds.includes(item.id)).map((item) => <blockquote className="report-quote" key={item.id}>
          <p>[{item.id}] “{item.quote}”</p><a href={item.url}>{item.url}</a>
        </blockquote>)}
      </> : <p className="report-muted">There is not enough completed research for an overall conclusion.</p>}
    </section>
    <footer className="report-footer">Brainstorm Studio · Research as of {report ? new Date(report.asOf).toLocaleDateString("en-GB") : "unknown"}</footer>
  </article>;
}

export function ReportPreview() {
  const [data, setData] = useState<{ workspace: WorkspaceState; run: WorkspaceRun } | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const params = new URLSearchParams(window.location.search), idea = params.get("idea"), runId = params.get("run");
    if (!idea || !runId) { setError("Choose a research run from your workspace."); return; }
    const controller = new AbortController();
    void fetch(`/api/workspaces/${encodeURIComponent(idea)}`, { cache: "no-store", signal: controller.signal }).then(async (response) => {
      if (!response.ok) throw new Error("Couldn’t open this workspace.");
      const snapshot = WorkspaceSnapshot.parse(await response.json()), run = snapshot.runs.find((item) => item.id === runId);
      if (!run || !run.result && !run.progress) throw new Error("This research report is not available.");
      setData({ workspace: snapshot.workspace, run });
    }).catch((failure: unknown) => { if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "Couldn’t open this report."); });
    return () => controller.abort();
  }, []);
  return <main className="report-preview">
    <div className="report-toolbar"><a href={data ? `/workspace?idea=${encodeURIComponent(data.workspace.id)}` : "/workspace"}>← Back to workspace</a>
      <span>Report preview</span><button type="button" disabled={!data} onClick={() => window.print()}>Print / Save as PDF ↗</button></div>
    {data ? <ReportDocument {...data} /> : <p className="report-loading" role={error ? "alert" : "status"}>{error || "Opening your report…"}</p>}
  </main>;
}

"use client";
import { useState } from "react";
import type { InsightResolution, MapInsight, ResearchReport } from "@brainstorm/shared";
import { researchSourceLabel } from "./research-summary";

export function InsightDetails({ insight, report, resolution, canCheck, outdated, onDiscuss, onCheck, onResolve }: {
  insight: MapInsight; report?: ResearchReport; resolution?: InsightResolution; canCheck: boolean; outdated: boolean;
  onDiscuss: () => void; onCheck: () => Promise<void>;
  onResolve: (action: "address" | "reopen", explanation?: string) => Promise<boolean>;
}) {
  const [explanation, setExplanation] = useState(resolution?.explanation ?? "");
  const [saving, setSaving] = useState(false), [checking, setChecking] = useState(false), [error, setError] = useState("");
  const obstacle = insight.kind !== "finding";
  const sources = report?.findings.filter((finding) => insight.findingIds.includes(finding.id)) ?? [];
  const save = async (action: "address" | "reopen") => {
    setSaving(true); setError("");
    const okay = await onResolve(action, explanation.trim());
    if (!okay) setError("Couldn’t save this change. Please try again.");
    setSaving(false);
  };
  return <div className="studio-insight-details">
    <p className="studio-insight-status">{resolution ? "Addressed by you" : insight.kind === "blocker" ? "⚠ Blocker" : insight.kind === "concern" ? "Needs checking · unverified" : "Finding"}</p>
    <p className="studio-insight-explanation">{insight.explanation}</p>
    {insight.nextCheck ? <section><h3>Next check</h3><p>{insight.nextCheck}</p></section> : null}
    <section aria-label="Supporting evidence"><h3>{sources.length ? "Evidence" : "Open question"}</h3>
      {sources.map((finding) => <blockquote className="studio-insight-source" key={finding.id}>
        <p>“{finding.quote}”</p>
        <a href={finding.url} target="_blank" rel="noopener noreferrer">{researchSourceLabel(finding)} ↗</a>
        <small>Read {new Date(finding.retrievedAt).toLocaleDateString("en-GB")}{finding.reportedDate ? ` · Reported ${finding.reportedDate}` : ""}</small>
      </blockquote>)}
      {insight.kind === "concern" ? <p className="studio-muted">This is an unresolved assumption, not a verified obstacle.</p> : null}
      {report?.questions.filter((q) => insight.questionIds.includes(q.id)).map((q) => <p key={q.id} className="studio-muted">{q.question} — {q.status.replaceAll("_", " ")}</p>)}
    </section>
    {resolution ? <section><h3>Addressed by you</h3><p>{resolution.explanation}</p><small>{new Date(resolution.addressedAt).toLocaleString("en-GB")}</small>
      <p className="studio-muted">Your explanation is saved. Research has not verified this solution.</p></section> : null}
    <div className="studio-dialog-actions">
      <button type="button" className="studio-secondary-button" onClick={onDiscuss}>Discuss in chat</button>
      <button type="button" className="studio-secondary-button" disabled={!canCheck || checking} onClick={async () => { setChecking(true); try { await onCheck(); } finally { setChecking(false); } }}>
        {checking ? "Starting…" : outdated ? "Research updated idea" : "Check this further"}</button>
    </div>
    {obstacle ? <section className="studio-resolution">
      {resolution ? <button type="button" className="studio-secondary-button" disabled={saving} onClick={() => void save("reopen")}>{saving ? "Saving…" : "Reopen"}</button> : <>
        <label htmlFor="studio-resolution-explanation">How have you addressed this?</label>
        <textarea id="studio-resolution-explanation" rows={3} maxLength={1500} value={explanation} onChange={(event) => setExplanation(event.target.value)} />
        <button type="button" className="studio-primary-button" disabled={saving || !explanation.trim()} onClick={() => void save("address")}>{saving ? "Saving…" : "Mark addressed"}</button>
      </>}
      {error ? <p role="alert" className="studio-inline-error">{error}</p> : null}
    </section> : null}
  </div>;
}

import { createHash } from "node:crypto";
import type { Dossier, IdeaSpec, ResearchReport, Validation } from "@brainstorm/shared";
import { judge } from "@brainstorm/rubric";
import { canonicalUrl, type ResearchResult } from "./stages/research.js";
import { writeProse } from "./stages/prose.js";
import type { LanguageModel } from "./model.js";

/** Keep original dates and both sides of disagreements; never sum funding rounds. */
export function mergeResearch(runId: string, marketId: string, fresh: ResearchResult, previous?: Dossier): Dossier {
  const competitors = [...(previous?.competitors ?? [])];
  const competitorIds = new Map<string, string>();
  for (const competitor of fresh.extracted.competitors) {
    const existing = competitors.find((item) => item.name.toLowerCase() === competitor.name.toLowerCase() ||
      item.domain && competitor.domain && item.domain.toLowerCase() === competitor.domain.toLowerCase());
    competitorIds.set(competitor.id, existing?.id ?? competitor.id);
    if (!existing) competitors.push(competitor);
  }
  const evidence = [...(previous?.evidence ?? [])];
  for (const row of fresh.extracted.evidence) {
    if (evidence.some((item) => canonicalUrl(item.url) === canonicalUrl(row.url) && item.quote === row.quote && item.kind === row.kind)) continue;
    const id = `ev_${createHash("sha256").update(`${runId}:${row.id}`).digest("hex").slice(0, 8)}`;
    evidence.push(row.kind === "complaint" || row.kind === "praise" ? { ...row, id, competitorId: competitorIds.get(row.competitorId) ?? row.competitorId } : { ...row, id });
  }
  const report: ResearchReport = { ...fresh.report, questions: [...(previous?.research?.questions ?? [])], findings: [...(previous?.research?.findings ?? [])] };
  const prefix = runId.replaceAll("-", "").slice(0, 8);
  const questionId = (id: string) => report.questions.some((question) => question.id === id) ? id : `${prefix}_${id}`;
  const ids = new Map<string, string>();
  for (const finding of fresh.report.findings) {
    const existing = report.findings.find((item) => canonicalUrl(item.url) === canonicalUrl(finding.url) && item.quote === finding.quote);
    const id = existing?.id ?? `${prefix}_${finding.id}`; ids.set(finding.id, id);
    if (!existing) report.findings.push({ ...finding, id, questionId: questionId(finding.questionId) });
  }
  for (const question of fresh.report.questions) {
    const newIds = question.findingIds.map((id) => ids.get(id)!).filter(Boolean);
    const coverage = question.coverage?.map((check) => ({ ...check, findingIds: check.findingIds.map((id) => ids.get(id)!).filter(Boolean) }));
    const previousIndex = report.questions.findIndex((existing) => existing.id === question.id);
    if (previousIndex < 0) report.questions.push({ ...question, id: questionId(question.id), findingIds: newIds, coverage });
    else {
      const existing = report.questions[previousIndex]!;
      const findingIds = [...new Set([...existing.findingIds, ...newIds])];
      const own = report.findings.filter((finding) => findingIds.includes(finding.id));
      const answered = [existing.status, question.status].some((status) => status === "answered" || status === "mixed");
      const mixed = own.some((finding) => finding.stance === "supporting") && own.some((finding) => finding.stance === "challenging");
      const mergedCoverage = coverage ? [...existing.coverage ?? []] : existing.coverage;
      for (const check of coverage ?? []) {
        const index = mergedCoverage!.findIndex((entry) => entry.id === check.id);
        if (index < 0) mergedCoverage!.push(check);
        else {
          const prior = mergedCoverage![index]!;
          mergedCoverage![index] = { ...check, searches: prior.searches + check.searches,
            findingIds: [...new Set([...prior.findingIds, ...check.findingIds])],
            ...(prior.status === "answered" ? { status: prior.status, gap: undefined } : {}) };
        }
      }
      const covered = mergedCoverage?.length ? mergedCoverage.every((check) => check.status === "answered") : answered;
      report.questions[previousIndex] = { ...existing, searches: existing.searches + question.searches, findingIds,
        coverage: mergedCoverage, status: covered ? mixed ? "mixed" : "answered" : own.length ? "partial" : question.status };
    }
  }
  return { id: `dos_${runId}`, marketId, gatheredAt: fresh.report.asOf,
    marketShape: fresh.extracted.marketShape === "unknown" && previous ? previous.marketShape : fresh.extracted.marketShape,
    competitors, evidence, complaintClusters: [],
    adapterStatuses: { search: fresh.failed ? "failed" : "ok" }, research: report };
}

export async function assessResearch(id: string, ideaText: string, spec: IdeaSpec, dossier: Dossier,
  model: LanguageModel, now: Date): Promise<Validation> {
  const result = judge({ evidence: dossier.evidence, competitors: dossier.competitors, marketShape: dossier.marketShape,
    adapterStatuses: dossier.adapterStatuses, research: dossier.research, statedWedge: spec.statedWedge, now });
  const prose = await writeProse(result, dossier.evidence, spec.statedWedge, model);
  return { id: `v_${id}`, ideaText, ideaSpec: spec, marketId: dossier.marketId, verdict: result.verdict,
    confidence: result.confidence, scores: result.scores, firedRule: result.firedRule, redirect: result.redirect,
    prose: prose.text, citedEvidenceIds: prose.citedIds, createdAt: now };
}

import { Inngest } from "inngest";
import { buildModels, research, mergeResearch, assessResearch, buildMapInsights, tokenize, type ResearchCheckpoint } from "@brainstorm/engine";
import { TavilyResearch, ResearchLimit, ResearchSourceError, abortable } from "@brainstorm/sources";
import { Dossier, Validation, WorkspaceRun, ideaText, isActiveRun, type ResearchArea, type ResearchStopReason } from "@brainstorm/shared";
import { db, getRun, updateRun, updateWorkspace, finishRun } from "./studio-db";
import { creditAccounting, reservedCredits } from "./studio-credits";

export const studioJobs = new Inngest({ id: "brainstorm-studio" });
export async function dispatchResearch(run: WorkspaceRun) {
  await studioJobs.send({ id: run.id, name: "studio/research.requested", data: { runId: run.id, workspaceId: run.workspaceId } });
}
const areaFor = (question: string): ResearchArea => /fund|invest|valuat|price|cost|money/i.test(question) ? "money"
  : /customer|demand|review|complaint|need/i.test(question) ? "customers"
  : /market size|market trend|market growth|market statistics|industry size/i.test(question) ? "market"
  : /manufactur|regulat|deliver|operat|fail|require/i.test(question) ? "practicality" : "competition";

export async function markResearchFailed(id: string) {
  await updateRun(id, (run) => {
    if (!isActiveRun(run)) return;
    run.status = run.progress?.findings.length ? "partial" : "failed";
    run.finishedAt = new Date().toISOString(); run.stage = "Research interrupted";
    run.error = "Research was interrupted. Checked findings are saved; you can request another run.";
  });
}

export const researchJob = studioJobs.createFunction({
  id: "workspace-research", triggers: { event: "studio/research.requested" }, retries: 0,
  concurrency: { limit: 1, key: "event.data.workspaceId" },
  onFailure: async ({ event }) => {
    const data = event.data as unknown as { event?: { data?: { runId?: string } } };
    if (data.event?.data?.runId) await markResearchFailed(data.event.data.runId);
  },
}, async ({ event, step }) => executeResearch(String(event.data.runId), async (name, work) => {
  const result = await step.run(name, work);
  return result as Awaited<ReturnType<typeof work>>;
}));

/** The same worker can be exercised offline with a checkpoint runner and fake providers. */
export async function executeResearch(id: string, execute: ResearchCheckpoint) {
  const step = { run: execute };
  const saved = await step.run("start", async () => {
    const run = await getRun(id);
    if (!isActiveRun(run) || run.cancelRequested) return run;
    return updateRun(id, (current) => {
      if (!isActiveRun(current) || current.cancelRequested) return;
      current.status = "running"; current.startedAt ??= new Date().toISOString(); current.stage = "Preparing research";
    });
  });
  const run = WorkspaceRun.parse(saved);
  if (!isActiveRun(run) || run.cancelRequested) return;
  const limit = run.mode === "focused" ? 5 : 100;
  const deadline = run.mode === "focused" ? 60_000 : 180_000;
  const checkpoint: ResearchCheckpoint = async (name, work) => {
    const result = await step.run(`research-${name}`, async () => {
      // Expected stops are data across the durable boundary. Inngest wraps
      // thrown errors, which would otherwise lose ResearchLimit's identity.
      try {
        if ((await getRun(id)).cancelRequested) return { kind: "stopped" as const, reason: "cancelled" as ResearchStopReason };
        return { kind: "result" as const, value: await work() };
      } catch (error) {
        if (error instanceof ResearchLimit) return { kind: "stopped" as const, reason: error.reason };
        if (error instanceof ResearchSourceError) return { kind: "source-error" as const, operation: error.operation, status: error.status };
        throw error;
      }
    });
    if (result.kind === "stopped") throw new ResearchLimit(result.reason);
    if (result.kind === "source-error") throw new ResearchSourceError(result.operation, result.status);
    return result.value as Awaited<ReturnType<typeof work>>;
  };
  const { models } = buildModels();
  const provider = new TavilyResearch(process.env.TAVILY_API_KEY!, fetch, limit, Date.now,
    creditAccounting(id, process.env.TAVILY_API_KEY!, limit));
  const priorSnapshot = await step.run("previous-report", async () => {
    if (run.mode !== "focused") return null;
    const sql = await db();
    const rows = await sql`SELECT data FROM studio_runs WHERE workspace_id=${run.workspaceId} AND id<>${id} AND JSON_UNQUOTE(JSON_EXTRACT(data,'$.revision'))=${String(run.revision)} AND JSON_TYPE(JSON_EXTRACT(data,'$.result')) <> 'NULL' ORDER BY created_at DESC LIMIT 1`;
    return rows[0] ? rows[0].data : null;
  });
  const parent = priorSnapshot ? WorkspaceRun.parse(priorSnapshot) : null;
  const topic = /market size|market trend|market growth|market statistics|industry size/i.test(run.focus) ? "market" : /fund|invest|valuat/i.test(run.focus) ? "funding" : /price|cost|econom/i.test(run.focus) ? "economics"
    : /fail|clos|shutdown/i.test(run.focus) ? "failures" : /manufactur|regulat|deliver|operat|require/i.test(run.focus) ? "delivery"
    : /customer|demand|review|complaint|need/i.test(run.focus) ? "customer_need" : "alternatives";
  const target = parent?.result?.dossier.research?.questions.find((question) => question.id === (run.focusQuestionId ?? topic) || !run.focusQuestionId && question.id.endsWith(`_${topic}`));
  const spec = { problem: ideaText(run.idea), payer: "unknown", currentAlternative: run.idea.alternative || "unknown", costOfInaction: "unknown",
    keywords: [tokenize(`${run.idea.description} ${run.idea.customer} ${run.idea.location}`).slice(0, 6).join(" ") || run.idea.description],
    ...(run.idea.approach ? { statedWedge: run.idea.approach } : {}) };
  const now = new Date(run.startedAt!);
  const found = await research(spec, provider, models.cheap, {
    now, startedAt: now.getTime(), deadlineMs: Math.max(1, deadline - 20_000), checkpoint, verifier: models.good,
    ...(run.mode === "focused" ? { focus: { question: target ? `${target.question} Requested focus: ${run.focus}` : run.focus,
      area: target?.area ?? areaFor(run.focus), ...(target ? { id: target.id, critical: target.critical } : {}) } } : {}),
    emit: (event) => {
      if (event.type === "note") console.info(`[research:${id}] ${event.text}`);
    },
    onProgress: async (progress) => {
      await updateRun(id, (current) => {
        if (current.status !== "running") return;
        if ((current.progress?.questions.reduce((total, q) => total + q.searches, 0) ?? 0) > progress.questions.reduce((total, q) => total + q.searches, 0)) return;
        current.progress = progress; current.stage = `Checked ${progress.questions.filter((q) => q.searches > 0).length} research questions`;
      });
    },
  });
  found.report.creditsReserved = await reservedCredits(id);
  const latest = await getRun(id);
  if (latest.cancelRequested) found.report.stopReason = "cancelled";
  const serializedResult = await step.run("assess-and-save", async () => {
    if ((await getRun(id)).cancelRequested || found.report.stopReason === "cancelled") {
      return finishRun(id, found.report, null, parent?.id ?? null);
    }
    // The checkpointed parent belongs to this exact confirmed idea version.
    const dossier = mergeResearch(id, parent?.result?.dossier.marketId ?? `market_${run.workspaceId}`, found, parent?.result?.dossier);
    const remaining = Math.max(1, Math.min(20_000, now.getTime() + deadline - Date.now()));
    const finalSignal = AbortSignal.timeout(remaining);
    const finalModel = { id: models.good.id, complete: (request: Parameters<typeof models.good.complete>[0]) => {
      if (Date.now() >= now.getTime() + deadline) return Promise.reject(new ResearchLimit("time_limit"));
      return abortable(models.good.complete({ ...request, signal: finalSignal }), finalSignal);
    } };
    const boundedReader = { id: models.cheap.id, complete: (request: Parameters<typeof models.cheap.complete>[0]) => {
      if (Date.now() >= now.getTime() + deadline) return Promise.reject(new ResearchLimit("time_limit"));
      return abortable(models.cheap.complete({ ...request, signal: finalSignal }), finalSignal);
    } };
    const [validation, mapInsights] = await Promise.all([
      assessResearch(id, ideaText(run.idea), spec, dossier, finalModel, now),
      buildMapInsights(run.idea, dossier.research, boundedReader, finalModel),
    ]);
    console.info(`[research:${id}] Map: ${mapInsights.filter((item) => item.kind === "finding").length} takeaways, ${mapInsights.filter((item) => item.kind !== "finding").length} obstacles`);
    return finishRun(id, found.report, { validation, dossier }, parent?.id ?? null, mapInsights);
  });
  await step.run("report-in-conversation", async () => {
    const current = await getRun(id);
    await updateWorkspace(run.workspaceId, (state) => {
      const messageId = `result-${id}`;
      if (state.messages.some((message) => message.id === messageId)) return;
      const result = serializedResult ? { validation: Validation.parse(serializedResult.validation), dossier: Dossier.parse(serializedResult.dossier) } : null;
      const labels = { BUILD_IT: "There’s an opening worth exploring.", BUILD_IT_DIFFERENTLY: "There’s an opening, but the approach needs work.",
        DONT_BUILD_IT: "The evidence argues against this idea as it stands.", GO_FIND_OUT: "We need more evidence before making a fair call." };
      const citations = result?.validation.citedEvidenceIds.flatMap((evidenceId) => {
        const row = result.dossier.evidence.find((item) => item.id === evidenceId);
        return row ? [{ id: row.id, url: row.url, quote: row.quote }] : [];
      }) ?? [];
      state.messages.push({ id: messageId, role: "assistant", kind: "result", createdAt: new Date().toISOString(), citations,
        text: result ? `${labels[result.validation.verdict]}\n\n${result.validation.prose.replace(/\[ev_[a-z0-9]+\]/gi, "").trim()}\n\nConfidence: ${result.validation.confidence.band}. ${current.progress?.findings.length ?? 0} checked findings.\n\n${result.validation.redirect ? `Next step: explore ${result.validation.redirect.theme}.` : "Next step: check the open questions on the map."}\n\nOpen a topic card for the evidence, or ask me about a finding.`
          : `Research stopped. We kept ${current.progress?.findings.length ?? 0} checked findings. You can discuss them or request another search.` });
    });
    return true;
  });
  return { runId: id };
}

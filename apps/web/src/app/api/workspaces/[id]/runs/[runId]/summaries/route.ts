import { randomUUID } from "node:crypto";
import { buildModels, summarizeTopics, type ModelRequest } from "@brainstorm/engine";
import { abortable } from "@brainstorm/sources";
import { isActiveRun } from "@brainstorm/shared";
import { assertSameOrigin, ownerId, getWorkspace, getRun, updateRun, safeError, StudioError } from "@/lib/server/studio-db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 45;

export async function POST(request: Request, context: { params: Promise<{ id: string; runId: string }> }) {
  try {
    assertSameOrigin(request);
    const { id, runId } = await context.params, owner = await ownerId();
    await getWorkspace(id, owner);
    const run = await getRun(runId);
    if (run.workspaceId !== id) throw new StudioError(404, "Research not found.");
    if (isActiveRun(run)) throw new StudioError(409, "Research is still running.");
    const body = await request.json().catch(() => ({})) as { retry?: boolean };
    const report = run.result?.dossier.research ?? run.progress;
    if (!report?.findings.length) return Response.json({ status: "empty" });
    const leaseId = randomUUID(), now = Date.now(); let acquired = false;
    await updateRun(runId, (current) => {
      if (current.workspaceId !== id || isActiveRun(current)) return;
      const state = current.topicSummaryState;
      if (state?.status === "running" && now - Date.parse(state.startedAt) < 50_000) return;
      if ((state?.status === "ready" || state?.status === "failed") && !body.retry) return;
      acquired = true;
      current.topicSummaryState = { status: "running", startedAt: new Date(now).toISOString(), leaseId, summaries: state?.summaries ?? [] };
    });
    if (!acquired) return Response.json({ status: "already-started" });
    const signal = AbortSignal.timeout(35_000), { models } = buildModels();
    const bounded = (model: typeof models.cheap) => ({ id: model.id, complete: (input: ModelRequest) => {
      signal.throwIfAborted(); return abortable(model.complete({ ...input, signal }), signal);
    } });
    try {
      const summaries = await summarizeTopics(run.idea, report, bounded(models.cheap), bounded(models.good));
      await updateRun(runId, (current) => { if (current.topicSummaryState?.leaseId === leaseId) {
        const previouslyVerified = current.topicSummaryState.summaries.filter((old) => !summaries.some((item) => item.topic === old.topic));
        current.topicSummaryState = { status: "ready", startedAt: current.topicSummaryState.startedAt, summaries: [...summaries, ...previouslyVerified] };
      } });
      return Response.json({ status: "ready" });
    } catch {
      await updateRun(runId, (current) => { if (current.topicSummaryState?.leaseId === leaseId) {
        current.topicSummaryState = { status: "failed", startedAt: current.topicSummaryState.startedAt, summaries: current.topicSummaryState.summaries };
      } });
      return Response.json({ status: "failed" });
    }
  } catch (error) { return safeError(error); }
}

import { randomUUID } from "node:crypto";
import { buildModels, presentIdea, type ModelRequest } from "@brainstorm/engine";
import { abortable } from "@brainstorm/sources";
import { sameWorkspaceIdea, type WorkspaceIdea } from "@brainstorm/shared";
import { assertSameOrigin, ownerId, getWorkspace, updateWorkspace, safeError } from "@/lib/server/studio-db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 45;

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(request);
    const id = (await context.params).id, owner = await ownerId();
    await getWorkspace(id, owner);
    const body = await request.json().catch(() => ({})) as { retry?: boolean };
    const leaseId = randomUUID(), now = Date.now(); let source: WorkspaceIdea | undefined;
    await updateWorkspace(id, (state) => {
      if (!Object.values(state.idea).some((value) => value.trim())) return;
      const previous = state.ideaPresentation, same = previous && sameWorkspaceIdea(previous.source, state.idea);
      if (same && previous.status === "running" && now - Date.parse(previous.startedAt) < 50_000) return;
      if (same && previous.status !== "running" && !body.retry) return;
      source = { ...state.idea };
      state.ideaPresentation = { status: "running", source, summaries: same ? previous.summaries : source,
        leaseId, startedAt: new Date(now).toISOString() };
    }, owner);
    if (!source) return Response.json({ status: "already-started" });
    const input = source, signal = AbortSignal.timeout(35_000), { models } = buildModels();
    const bounded = (model: typeof models.cheap) => ({ id: model.id, complete: (request: ModelRequest) => {
      signal.throwIfAborted(); return abortable(model.complete({ ...request, signal }), signal);
    } });
    try {
      const result = await presentIdea(input, bounded(models.cheap), bounded(models.good));
      await updateWorkspace(id, (state) => {
        if (state.ideaPresentation?.leaseId !== leaseId || !sameWorkspaceIdea(state.idea, input)) return;
        state.ideaPresentation = { status: result.complete ? "ready" : "partial", source: input, summaries: result.summaries,
          startedAt: state.ideaPresentation.startedAt };
      }, owner);
      return Response.json({ status: result.complete ? "ready" : "partial" });
    } catch {
      await updateWorkspace(id, (state) => {
        if (state.ideaPresentation?.leaseId !== leaseId || !sameWorkspaceIdea(state.idea, input)) return;
        state.ideaPresentation = { status: "failed", source: input, summaries: state.ideaPresentation.summaries,
          startedAt: state.ideaPresentation.startedAt };
      }, owner);
      return Response.json({ status: "failed" });
    }
  } catch (error) { return safeError(error); }
}

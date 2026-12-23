import { InsightResolutionInput, isActiveRun } from "@brainstorm/shared";
import { assertSameOrigin, ownerId, getWorkspace, getRun, updateWorkspace, safeError, StudioError } from "@/lib/server/studio-db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(request);
    const owner = await ownerId(), id = (await context.params).id;
    await getWorkspace(id, owner);
    const input = InsightResolutionInput.safeParse(await request.json());
    if (!input.success) throw new StudioError(400, "Choose a blocker and an action.");
    const body = input.data, run = await getRun(body.runId);
    if (run.workspaceId !== id) throw new StudioError(404, "This research does not belong to this idea.");
    const insight = run.mapInsights?.find((item) => item.id === body.insightId);
    if (isActiveRun(run) || !insight || insight.kind === "finding") throw new StudioError(400, "Choose a saved blocker or concern.");
    if (body.action === "address" && !body.explanation) throw new StudioError(400, "Explain how you addressed this.");
    await updateWorkspace(id, (state) => {
      const key = `${run.id}:${insight.id}`;
      state.insightResolutions ??= {};
      if (body.action === "reopen") delete state.insightResolutions[key];
      else state.insightResolutions[key] = { runId: run.id, insightId: insight.id,
        explanation: body.explanation!, addressedAt: new Date().toISOString() };
    }, owner);
    return Response.json({ saved: true });
  } catch (error) { return safeError(error); }
}

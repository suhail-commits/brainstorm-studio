import { assertSameOrigin, ownerId, safeError, requestStop, getRun, getWorkspace } from "@/lib/server/studio-db";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try { const run = await getRun((await context.params).id); await getWorkspace(run.workspaceId, await ownerId()); return Response.json(run); } catch (error) { return safeError(error); }
}
export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  try { assertSameOrigin(request); return Response.json(await requestStop((await context.params).id, await ownerId())); } catch (error) { return safeError(error); }
}

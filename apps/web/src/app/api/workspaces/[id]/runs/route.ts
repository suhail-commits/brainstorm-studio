import { RunInputSchema } from "@brainstorm/shared";
import { assertSameOrigin, ownerId, safeError, snapshot, StudioError } from "@/lib/server/studio-db";
import { startResearch } from "@/lib/server/studio-service";
export const runtime = "nodejs";
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(request); const input = RunInputSchema.safeParse(await request.json());
    if (!input.success) throw new StudioError(400, "Confirm the current idea before starting research.");
    const owner = await ownerId(), { id } = await context.params;
    await startResearch(owner, id, input.data);
    return Response.json(await snapshot(id, owner), { status: 202 });
  } catch (error) { return safeError(error); }
}

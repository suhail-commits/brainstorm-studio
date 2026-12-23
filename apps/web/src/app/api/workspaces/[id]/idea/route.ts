import { IdeaEditInput } from "@brainstorm/shared";
import { assertSameOrigin, ownerId, safeError, updateWorkspace, snapshot, StudioError } from "@/lib/server/studio-db";
import { editIdea } from "@/lib/server/studio-service";
export const runtime = "nodejs";
export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(request); const input = IdeaEditInput.safeParse(await request.json());
    if (!input.success) throw new StudioError(400, "That card couldn’t be saved. Please shorten the text and try again.");
    const owner = await ownerId(), { id } = await context.params;
    await updateWorkspace(id, (state) => editIdea(state, input.data.revision, input.data.key, input.data.value), owner);
    return Response.json(await snapshot(id, owner));
  } catch (error) { return safeError(error); }
}

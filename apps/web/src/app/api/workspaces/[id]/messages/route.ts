import { MessageInput } from "@brainstorm/shared";
import { assertSameOrigin, ownerId, safeError, StudioError } from "@/lib/server/studio-db";
import { sendMessage } from "@/lib/server/studio-service";
export const runtime = "nodejs";
export const maxDuration = 60;
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(request); const input = MessageInput.safeParse(await request.json());
    if (!input.success) throw new StudioError(400, "Write a message of up to 8,000 characters.");
    return Response.json(await sendMessage(await ownerId(), (await context.params).id, input.data));
  } catch (error) { return safeError(error); }
}

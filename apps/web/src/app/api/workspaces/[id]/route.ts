import { assertSameOrigin, ownerId, snapshot, updateWorkspace, safeError, StudioError } from "@/lib/server/studio-db";
import { ideaMap } from "@/lib/workspace/idea-map";
import { LEGACY_MAP_POSITION_PREFIX, MAP_POSITION_PREFIX } from "@/lib/workspace/workspace-layout";
type Context = { params: Promise<{ id: string }> };
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(_request: Request, context: Context) {
  try { return Response.json(await snapshot((await context.params).id, await ownerId())); } catch (error) { return safeError(error); }
}
export async function PATCH(request: Request, context: Context) {
  try {
    assertSameOrigin(request); const body = await request.json();
    const id = (await context.params).id, owner = await ownerId();
    const prefix = typeof body.position?.id === "string" ? [MAP_POSITION_PREFIX, LEGACY_MAP_POSITION_PREFIX].find((value) => body.position.id.startsWith(value)) : undefined;
    const positionId = prefix ? body.position.id.slice(prefix.length) : body.position?.id;
    let insightPosition = false;
    if (typeof positionId === "string" && positionId.includes(":")) {
      const saved = await snapshot(id, owner);
      insightPosition = saved.runs.some((run) => ideaMap(saved.workspace.idea, run).some((card) => card.id === positionId));
    }
    await updateWorkspace(id, (state) => {
      if (typeof body.title === "string" && body.title.trim()) state.title = body.title.trim().slice(0, 100);
      if (body.position && typeof body.position.id === "string" && typeof positionId === "string" && (insightPosition || /^(description|customer|problem|approach|location|alternative|area-(competition|customers|money|practicality|market)|topic-(alternatives|customer_need|economics|funding|delivery|failures|market|other))$/.test(positionId)) &&
        Number.isFinite(body.position.x) && Number.isFinite(body.position.y)) {
        state.positions[body.position.id] = { x: Math.max(-5000, Math.min(5000, body.position.x)), y: Math.max(-5000, Math.min(5000, body.position.y)) };
      } else if (!body.title) throw new StudioError(400, "Choose a title or card position to update.");
    }, owner);
    return Response.json({ saved: true });
  } catch (error) { return safeError(error); }
}

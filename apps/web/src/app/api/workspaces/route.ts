import { assertSameOrigin, ownerId, listWorkspaces, createWorkspace, safeError, databaseConfigured, researchConfigured } from "@/lib/server/studio-db";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET() {
  if (!databaseConfigured()) return Response.json({ configured: false, workspaces: [], researchAvailable: false });
  try { return Response.json({ configured: true, workspaces: await listWorkspaces(await ownerId()), researchAvailable: researchConfigured() }); } catch (error) { return safeError(error); }
}
export async function POST(request: Request) {
  try { assertSameOrigin(request); return Response.json(await createWorkspace(await ownerId()), { status: 201 }); } catch (error) { return safeError(error); }
}

import { connectStudioSql, type StudioSql } from "./studio-sql";
import { STUDIO_SCHEMA } from "./studio-schema";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { WorkspaceState, WorkspaceRun, isActiveRun, type WorkspaceSnapshot, type ResearchReport, type MapInsight } from "@brainstorm/shared";

let connection: StudioSql | undefined;
let initialization: Promise<unknown> | undefined;
export function databaseConfigured(): boolean { return Boolean(process.env.DATABASE_URL); }
export function jobsConfigured(): boolean {
  return process.env.INNGEST_DEV === "1" || Boolean(process.env.INNGEST_EVENT_KEY && process.env.INNGEST_SIGNING_KEY);
}
export function researchConfigured(): boolean {
  return jobsConfigured() && Boolean(process.env.TAVILY_API_KEY && process.env.CHEAP_API_KEY && process.env.CHEAP_MODEL && process.env.CHEAP_BASE_URL);
}
export async function db() {
  if (!process.env.DATABASE_URL) throw new StudioError(503, "Saved workspaces need a database connection. Add DATABASE_URL to the server settings.");
  connection ??= connectStudioSql(process.env.DATABASE_URL);
  initialization ??= (async () => {
    try {
      const marker = await connection!`SELECT application,version FROM studio_schema WHERE id=1`;
      if (marker[0]?.application === "brainstorm-studio" && marker[0]?.version === 1) return;
      throw new Error("Unexpected database ownership marker.");
    } catch (error) {
      if ((error as { code?: string }).code !== "ER_NO_SUCH_TABLE") throw error;
      // Local MySQL can bootstrap itself. TiDB is provisioned beforehand with
      // an administrator; its application login has DML permissions only.
      if (!/^(localhost|127\.0\.0\.1)$/.test(new URL(process.env.DATABASE_URL!).hostname)) throw new Error("Prepare the isolated TiDB database before starting the app.");
      for (const statement of STUDIO_SCHEMA) await connection!.statement(statement);
    }
  })().catch((error) => { initialization = undefined; throw error; });
  await initialization;
  return connection;
}
export class StudioError extends Error { constructor(readonly status: number, message: string) { super(message); } }
export const digest = (value: string) => createHash("sha256").update(value).digest("hex");
export async function ownerId(): Promise<string> {
  const jar = await cookies();
  let token = jar.get("studio_owner")?.value;
  if (!token || !/^[a-f0-9]{64}$/.test(token)) {
    token = randomBytes(32).toString("hex");
    jar.set("studio_owner", token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 365 });
  }
  return digest(token);
}
export function assertSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) throw new StudioError(403, "This request must come from the workspace.");
}
export function safeError(error: unknown): Response {
  if (error instanceof StudioError) return Response.json({ error: error.message }, { status: error.status });
  console.error("Workspace operation failed:", error instanceof Error ? error.name : "unknown error");
  return Response.json({ error: "We couldn’t save or load this workspace. Please try again." }, { status: 503 });
}
export async function getWorkspace(id: string, owner?: string): Promise<WorkspaceState> {
  if (!/^[a-f0-9-]{36}$/i.test(id)) throw new StudioError(404, "Workspace not found.");
  const sql = await db();
  const rows = owner ? await sql`SELECT data FROM studio_workspaces WHERE id=${id} AND owner=${owner}`
    : await sql`SELECT data FROM studio_workspaces WHERE id=${id}`;
  if (!rows[0]) throw new StudioError(404, "Workspace not found.");
  return WorkspaceState.parse(rows[0].data);
}
export async function listWorkspaces(owner: string) {
  const sql = await db();
  const rows = await sql`SELECT id, JSON_UNQUOTE(JSON_EXTRACT(data,'$.title')) AS title, updated_at FROM studio_workspaces WHERE owner=${owner} ORDER BY updated_at DESC LIMIT 100`;
  return rows.map((row) => ({ id: String(row.id), title: String(row.title), updatedAt: new Date(String(row.updated_at)).toISOString() }));
}
export async function createWorkspace(owner: string) {
  const now = new Date().toISOString();
  const state = WorkspaceState.parse({ id: randomUUID(), title: "Untitled idea", idea: {}, revision: 0, confirmedRevision: null,
    messages: [], positions: {}, createdAt: now, updatedAt: now });
  const sql = await db();
  await sql`INSERT INTO studio_workspaces(id,owner,data) VALUES(${state.id},${owner},${sql.json(state)})`;
  return state;
}
/** Row locks merge chat, map edits and worker updates without lost writes. */
export async function updateWorkspace(id: string, change: (state: WorkspaceState) => void, owner?: string) {
  const sql = await db();
  return sql.begin(async (tx) => {
    const rows = owner ? await tx`SELECT data FROM studio_workspaces WHERE id=${id} AND owner=${owner} FOR UPDATE`
      : await tx`SELECT data FROM studio_workspaces WHERE id=${id} FOR UPDATE`;
    if (!rows[0]) throw new StudioError(404, "Workspace not found.");
    const state = WorkspaceState.parse(rows[0].data);
    change(state); state.updatedAt = new Date().toISOString();
    const valid = WorkspaceState.parse(state);
    await tx`UPDATE studio_workspaces SET data=${tx.json(valid)},updated_at=now() WHERE id=${id}`;
    return valid;
  });
}
export async function getRun(id: string): Promise<WorkspaceRun> {
  if (!/^[a-f0-9-]{36}$/i.test(id)) throw new StudioError(404, "Research not found.");
  const sql = await db(); const rows = await sql`SELECT data FROM studio_runs WHERE id=${id}`;
  if (!rows[0]) throw new StudioError(404, "Research not found.");
  return WorkspaceRun.parse(rows[0].data);
}
export async function updateRun(id: string, change: (run: WorkspaceRun) => void) {
  const sql = await db();
  return sql.begin(async (tx) => {
    const rows = await tx`SELECT data FROM studio_runs WHERE id=${id} FOR UPDATE`;
    if (!rows[0]) throw new StudioError(404, "Research not found.");
    const run = WorkspaceRun.parse(rows[0].data); change(run);
    const valid = WorkspaceRun.parse(run);
    await tx`UPDATE studio_runs SET data=${tx.json(JSON.parse(JSON.stringify(valid)))}, status=${valid.status} WHERE id=${id}`;
    return valid;
  });
}
export async function snapshot(id: string, owner: string): Promise<WorkspaceSnapshot> {
  const workspace = await getWorkspace(id, owner); const sql = await db();
  const rows = await sql`SELECT data FROM studio_runs WHERE workspace_id=${id} ORDER BY created_at DESC LIMIT 100`;
  return { workspace, runs: rows.map((row) => WorkspaceRun.parse(row.data)), researchAvailable: researchConfigured() };
}
export async function insertRun(run: WorkspaceRun, owner: string) {
  const sql = await db();
  return sql.begin(async (tx) => {
    const rows = await tx`SELECT data FROM studio_workspaces WHERE id=${run.workspaceId} AND owner=${owner} FOR UPDATE`;
    if (!rows[0]) throw new StudioError(404, "Workspace not found.");
    const state = WorkspaceState.parse(rows[0].data);
    if (state.revision !== run.revision) throw new StudioError(409, "The idea changed. Confirm the latest version before researching.");
    const existing = await tx`SELECT data FROM studio_runs WHERE id=${run.id}`;
    if (existing[0]) {
      const previous = WorkspaceRun.parse(existing[0].data);
      if (previous.workspaceId !== run.workspaceId) throw new StudioError(409, "That research request belongs to another workspace.");
      return previous;
    }
    const active = await tx`SELECT id FROM studio_runs WHERE workspace_id=${run.workspaceId} AND status IN ('queued','running')`;
    if (active.length) { run.status = "waiting"; run.stage = "Waiting for the current research to finish"; }
    state.confirmedRevision = state.revision;
    await tx`UPDATE studio_workspaces SET data=${tx.json(state)},updated_at=now() WHERE id=${state.id}`;
    await tx`INSERT INTO studio_runs(id,workspace_id,status,data) VALUES(${run.id},${run.workspaceId},${run.status},${tx.json(JSON.parse(JSON.stringify(run)))})`;
    return run;
  });
}
export async function requestStop(id: string, owner: string) {
  const run = await getRun(id); await getWorkspace(run.workspaceId, owner);
  return updateRun(id, (current) => {
    if (!isActiveRun(current)) return;
    current.cancelRequested = true; current.stage = "Stopping research…";
    if (current.status === "queued" || current.status === "waiting") { current.status = "cancelled"; current.finishedAt = new Date().toISOString(); current.stage = "Research stopped"; }
  });
}

/** Publish the report and terminal status together; a concurrent Stop wins. */
export async function finishRun(id: string, report: ResearchReport, result: NonNullable<WorkspaceRun["result"]> | null, parentId: string | null, mapInsights?: MapInsight[]) {
  const sql = await db();
  return sql.begin(async (tx) => {
    const rows = await tx`SELECT data FROM studio_runs WHERE id=${id} FOR UPDATE`;
    if (!rows[0]) throw new StudioError(404, "Research not found.");
    const run = WorkspaceRun.parse(rows[0].data);
    run.progress = report; run.finishedAt = new Date().toISOString(); run.parentId = parentId;
    if (run.cancelRequested || report.stopReason === "cancelled" || !result) {
      run.mapInsights = [];
      run.status = "cancelled"; run.result = null; run.stage = "Research stopped; checked findings saved";
    } else {
      if (mapInsights) run.mapInsights = mapInsights;
      run.result = result; run.status = ["complete", "no_progress"].includes(report.stopReason) ? "complete" : "partial";
      run.stage = run.status === "complete" ? "Research complete" : "Research finished with gaps";
      await tx`INSERT INTO studio_validations(id,data) VALUES(${result.validation.id},${tx.json(JSON.parse(JSON.stringify(result)))}) ON DUPLICATE KEY UPDATE id=id`;
    }
    await tx`UPDATE studio_runs SET data=${tx.json(JSON.parse(JSON.stringify(run)))},status=${run.status} WHERE id=${id}`;
    return run.result;
  });
}

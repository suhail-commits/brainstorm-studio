import { beforeEach, describe, expect, it, vi } from "vitest";
import { WorkspaceRun, WorkspaceState } from "@brainstorm/shared";
import { assertSameOrigin, getWorkspace, getRun, updateWorkspace } from "@/lib/server/studio-db";
import { PATCH } from "./route";

vi.mock("@/lib/server/studio-db", () => {
  class StudioError extends Error { constructor(public status: number, message: string) { super(message); } }
  return { StudioError, assertSameOrigin: vi.fn(), ownerId: vi.fn(async () => "owner"), getWorkspace: vi.fn(), getRun: vi.fn(), updateWorkspace: vi.fn(),
    safeError: (error: unknown) => Response.json({ error: error instanceof Error ? error.message : "Failed" }, { status: error instanceof StudioError ? error.status : 503 }) };
});
let workspace: WorkspaceState, run: WorkspaceRun;
const call = (body: unknown) => PATCH(new Request("http://localhost/api/workspaces/workspace/insights", { method: "PATCH",
  headers: { "content-type": "application/json" }, body: JSON.stringify(body) }), { params: Promise.resolve({ id: "workspace" }) });
beforeEach(() => {
  vi.clearAllMocks();
  workspace = WorkspaceState.parse({ id: "workspace", title: "Servers", idea: {}, revision: 1, confirmedRevision: 1,
    messages: [], positions: {}, createdAt: "2026-11-03", updatedAt: "2026-11-03" });
  run = WorkspaceRun.parse({ id: "run", workspaceId: workspace.id, revision: 1, idea: {}, mode: "full", focus: "", parentId: null,
    status: "partial", stage: "Done", createdAt: "2026-11-03", startedAt: null, finishedAt: null, cancelRequested: false, progress: null, error: null, result: null,
    mapInsights: [{ id: "obstacle", kind: "blocker", title: "Cost", explanation: "Costs exceed the selling price.", ideaKey: "approach", findingIds: ["cost"], questionIds: [], nextCheck: "Get a revised quote." }] });
  vi.mocked(getWorkspace).mockResolvedValue(workspace);
  vi.mocked(getRun).mockResolvedValue(run);
  vi.mocked(updateWorkspace).mockImplementation(async (_id, change) => { change(workspace); return structuredClone(workspace); });
});
describe("insight resolution ownership and persistence", () => {
  it("saves the explanation and reopens without changing research or idea revision", async () => {
    expect((await call({ runId: "run", insightId: "obstacle", action: "address", explanation: "I found a cheaper board." })).status).toBe(200);
    expect(assertSameOrigin).toHaveBeenCalled();
    expect(getWorkspace).toHaveBeenCalledWith("workspace", "owner");
    expect(workspace.insightResolutions?.["run:obstacle"]).toMatchObject({ runId: "run", insightId: "obstacle", explanation: "I found a cheaper board." });
    expect(WorkspaceState.parse(JSON.parse(JSON.stringify(workspace))).insightResolutions?.["run:obstacle"]).toBeDefined();
    expect(workspace.revision).toBe(1);
    expect(run.mapInsights?.[0]?.kind).toBe("blocker");
    expect((await call({ runId: "run", insightId: "obstacle", action: "reopen" })).status).toBe(200);
    expect(workspace.insightResolutions?.["run:obstacle"]).toBeUndefined();
  });
  it("requires an explanation and a saved obstacle", async () => {
    for (const body of [
      { runId: "run", insightId: "obstacle", action: "address", explanation: "   " },
      { runId: "run", insightId: "invented", action: "reopen" },
      { runId: "run", insightId: "obstacle", action: "invalid" },
    ]) expect((await call(body)).status).toBe(400);
    run.mapInsights![0]!.kind = "finding";
    expect((await call({ runId: "run", insightId: "obstacle", action: "address", explanation: "Done" })).status).toBe(400);
    expect(updateWorkspace).not.toHaveBeenCalled();
  });
  it("rejects research from another workspace", async () => {
    run.workspaceId = "someone-else";
    expect((await call({ runId: "run", insightId: "obstacle", action: "reopen" })).status).toBe(404);
    expect(updateWorkspace).not.toHaveBeenCalled();
  });
  it("requires workspace ownership before looking up the research run", async () => {
    vi.mocked(getWorkspace).mockRejectedValueOnce(new Error("Access denied"));
    await call({ runId: "run", insightId: "obstacle", action: "reopen" });
    expect(getRun).not.toHaveBeenCalled();
    expect(updateWorkspace).not.toHaveBeenCalled();
  });
});

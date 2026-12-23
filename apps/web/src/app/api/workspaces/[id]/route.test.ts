import { beforeEach, describe, expect, it, vi } from "vitest";
import { WorkspaceIdea, WorkspaceRun, WorkspaceState } from "@brainstorm/shared";
import { snapshot, updateWorkspace } from "@/lib/server/studio-db";
import { PATCH } from "./route";

vi.mock("@/lib/server/studio-db", () => {
  class StudioError extends Error { constructor(public status: number, message: string) { super(message); } }
  return { StudioError, assertSameOrigin: vi.fn(), ownerId: vi.fn(async () => "owner"), snapshot: vi.fn(), updateWorkspace: vi.fn(),
    safeError: (error: unknown) => Response.json({ error: error instanceof Error ? error.message : "Failed" }, { status: error instanceof StudioError ? error.status : 503 }) };
});
let workspace: WorkspaceState, run: WorkspaceRun;
const patch = (position: unknown) => PATCH(new Request("http://localhost/api/workspaces/idea", { method: "PATCH", body: JSON.stringify({ position }), headers: { "content-type": "application/json" } }),
  { params: Promise.resolve({ id: "idea" }) });
beforeEach(() => {
  vi.clearAllMocks();
  workspace = WorkspaceState.parse({ id: "idea", title: "Servers", idea: { description: "Servers" }, revision: 1, confirmedRevision: 1,
    messages: [], positions: { description: { x: 10, y: 20 } }, createdAt: "2026-11-04", updatedAt: "2026-11-04" });
  run = WorkspaceRun.parse({ id: "run", workspaceId: "idea", revision: 1, idea: WorkspaceIdea.parse({ description: "Servers" }),
    mode: "full", focus: "", parentId: null, status: "complete", stage: "Done", createdAt: "2026-11-04", startedAt: null, finishedAt: null,
    cancelRequested: false, progress: null, error: null, result: null,
    mapInsights: [{ id: "obstacle", kind: "blocker", title: "Cost", explanation: "Cost is high.", ideaKey: "description", findingIds: [], questionIds: [], nextCheck: "Check costs." }] });
  vi.mocked(snapshot).mockImplementation(async () => ({ workspace: structuredClone(workspace), runs: [run], researchAvailable: true }));
  vi.mocked(updateWorkspace).mockImplementation(async (_id, change) => { change(workspace); return structuredClone(workspace); });
});
describe("grouped map positions", () => {
  it("stores new positions without overwriting positions from the previous layout", async () => {
    expect((await patch({ id: "grouped:description", x: 200, y: 300 })).status).toBe(200);
    expect((await patch({ id: "grouped:topic-economics", x: 800, y: 400 })).status).toBe(200);
    expect(workspace.positions.description).toEqual({ x: 10, y: 20 });
    expect(workspace.positions["grouped:description"]).toEqual({ x: 200, y: 300 });
    expect(workspace.positions["grouped:topic-economics"]).toEqual({ x: 800, y: 400 });
    expect((await patch({ id: "clusters:description", x: 5, y: 15 })).status).toBe(200);
    expect(workspace.positions["clusters:description"]).toEqual({ x: 5, y: 15 });
    expect(workspace.positions["grouped:description"]).toEqual({ x: 200, y: 300 });
  });
  it("allows only obstacle cards actually in the workspace", async () => {
    expect((await patch({ id: "grouped:run:obstacle", x: 800, y: 400 })).status).toBe(200);
    expect(workspace.positions["grouped:run:obstacle"]).toEqual({ x: 800, y: 400 });
    expect(snapshot).toHaveBeenCalledWith("idea", "owner");
    expect((await patch({ id: "grouped:other:obstacle", x: 1, y: 2 })).status).toBe(400);
    expect((await patch({ id: "clusters:run:obstacle", x: 700, y: 500 })).status).toBe(200);
  });
});

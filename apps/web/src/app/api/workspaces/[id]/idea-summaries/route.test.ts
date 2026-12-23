import { beforeEach, describe, expect, it, vi } from "vitest";
import { WorkspaceState } from "@brainstorm/shared";
import { buildModels, presentIdea } from "@brainstorm/engine";
import { getWorkspace, updateWorkspace } from "@/lib/server/studio-db";
import { POST } from "./route";

vi.mock("@brainstorm/engine", async (original) => ({ ...await original<typeof import("@brainstorm/engine")>(), buildModels: vi.fn(), presentIdea: vi.fn() }));
vi.mock("@/lib/server/studio-db", () => ({ assertSameOrigin: vi.fn(), ownerId: vi.fn(async () => "owner"), getWorkspace: vi.fn(), updateWorkspace: vi.fn(),
  safeError: (error: unknown) => Response.json({ error: error instanceof Error ? error.message : "Failed" }, { status: 503 }) }));
let workspace: WorkspaceState;
const post = (body: unknown = {}) => POST(new Request("http://localhost/api/workspaces/idea/idea-summaries", { method: "POST",
  headers: { "content-type": "application/json" }, body: JSON.stringify(body) }), { params: Promise.resolve({ id: "idea" }) });
beforeEach(() => {
  vi.clearAllMocks();
  workspace = WorkspaceState.parse({ id: "idea", title: "Servers", idea: { description: "i sell servers", customer: "like developers" },
    revision: 4, confirmedRevision: 4, messages: [], positions: {}, createdAt: "2026-11-03", updatedAt: "2026-11-03" });
  vi.mocked(getWorkspace).mockResolvedValue(workspace);
  vi.mocked(updateWorkspace).mockImplementation(async (_id, change) => { change(workspace); return structuredClone(workspace); });
  const model = { id: "fake", complete: async () => "{}" };
  vi.mocked(buildModels).mockReturnValue({ models: { cheap: model, good: model }, report: { cheap: "fake", good: "fake", warnings: [] } });
  vi.mocked(presentIdea).mockReset().mockResolvedValue({ summaries: { ...workspace.idea, customer: "Developers." }, complete: true });
});
describe("saved idea card summaries", () => {
  it("caches presentation without changing idea, revision or research confirmation", async () => {
    expect((await post()).status).toBe(200);
    expect(workspace.ideaPresentation?.summaries.customer).toBe("Developers.");
    expect(workspace.idea.customer).toBe("like developers");
    expect(workspace.revision).toBe(4); expect(workspace.confirmedRevision).toBe(4);
    await post(); expect(presentIdea).toHaveBeenCalledTimes(1);
  });
  it("keeps failed text available and retries only on request", async () => {
    vi.mocked(presentIdea).mockRejectedValueOnce(new Error("unavailable"));
    await post(); expect(workspace.ideaPresentation?.status).toBe("failed");
    expect(workspace.ideaPresentation?.summaries.customer).toBe("like developers");
    await post(); expect(presentIdea).toHaveBeenCalledTimes(1);
    await post({ retry: true }); expect(workspace.ideaPresentation?.status).toBe("ready");
  });
  it("does not overwrite an idea edited while a model call is running", async () => {
    let finish: ((value: Awaited<ReturnType<typeof presentIdea>>) => void) | undefined;
    vi.mocked(presentIdea).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    const request = post(); await vi.waitFor(() => expect(finish).toBeDefined());
    const original = { ...workspace.idea };
    workspace.idea.customer = "Manual edit: schools"; workspace.revision++;
    finish!({ summaries: { ...original, customer: "Developers." }, complete: true }); await request;
    expect(workspace.idea.customer).toBe("Manual edit: schools");
    expect(workspace.ideaPresentation?.summaries.customer).not.toBe("Developers.");
    await post(); expect(workspace.ideaPresentation?.source.customer).toBe("Manual edit: schools");
  });
  it("checks ownership before generating or saving summaries", async () => {
    vi.mocked(getWorkspace).mockRejectedValueOnce(new Error("forbidden"));
    await post(); expect(updateWorkspace).not.toHaveBeenCalled(); expect(presentIdea).not.toHaveBeenCalled();
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";
import { WorkspaceRun, WorkspaceState } from "@brainstorm/shared";
import { summarizeTopics, buildModels } from "@brainstorm/engine";
import { getRun, getWorkspace, updateRun } from "@/lib/server/studio-db";
import { POST } from "./route";

vi.mock("@brainstorm/engine", async (original) => ({ ...await original<typeof import("@brainstorm/engine")>(), summarizeTopics: vi.fn(), buildModels: vi.fn() }));
vi.mock("@/lib/server/studio-db", () => {
  class StudioError extends Error { constructor(public status: number, message: string) { super(message); } }
  return { StudioError, assertSameOrigin: vi.fn(), ownerId: vi.fn(async () => "owner"), getWorkspace: vi.fn(), getRun: vi.fn(), updateRun: vi.fn(),
    safeError: (error: unknown) => Response.json({ error: error instanceof Error ? error.message : "Failed" }, { status: error instanceof StudioError ? error.status : 503 }) };
});
let workspace: WorkspaceState, run: WorkspaceRun;
const summary = { topic: "economics" as const, text: "A server is listed at INR 9000.", findingIds: ["price"] };
const post = (body: unknown = {}) => POST(new Request("http://localhost/api/workspaces/idea/runs/run/summaries", { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } }),
  { params: Promise.resolve({ id: "idea", runId: "run" }) });
beforeEach(() => {
  vi.clearAllMocks();
  workspace = WorkspaceState.parse({ id: "idea", title: "Servers", idea: {}, revision: 1, confirmedRevision: 1, messages: [], positions: {}, createdAt: "2026-11-03", updatedAt: "2026-11-03" });
  run = WorkspaceRun.parse({ id: "run", workspaceId: "idea", revision: 1, idea: { description: "Servers" }, mode: "full", focus: "", parentId: null,
    status: "partial", stage: "Done", createdAt: "2026-11-03", startedAt: null, finishedAt: null, cancelRequested: false, result: null, error: null,
    progress: { version: 1, stopReason: "time_limit", creditsReserved: 1, creditLimit: 100, elapsedMs: 10, errors: [], asOf: "2026-11-03",
      questions: [{ id: "economics", area: "money", critical: true, question: "Prices?", status: "partial", searches: 1, findingIds: ["price"] }],
      findings: [{ id: "price", questionId: "economics", kind: "price", stance: "neutral", sourceRole: "primary", quote: "Server price is INR 9000.", url: "https://example.com/price", retrievedAt: "2026-11-03" }] } });
  vi.mocked(getWorkspace).mockResolvedValue(workspace); vi.mocked(getRun).mockImplementation(async () => structuredClone(run));
  vi.mocked(updateRun).mockImplementation(async (_id, change) => { change(run); return structuredClone(run); });
  const model = { id: "fake", complete: async () => "{}" };
  vi.mocked(buildModels).mockReturnValue({ models: { cheap: model, good: model }, report: { cheap: "fake", good: "fake", warnings: [] } });
  vi.mocked(summarizeTopics).mockReset().mockResolvedValue([summary]);
});
describe("cached topic summaries", () => {
  it("saves a single result and does not regenerate a cached run", async () => {
    expect((await post()).status).toBe(200);
    expect(run.topicSummaryState).toMatchObject({ status: "ready", summaries: [summary] });
    expect(vi.mocked(summarizeTopics)).toHaveBeenCalledTimes(1);
    await post(); expect(vi.mocked(summarizeTopics)).toHaveBeenCalledTimes(1);
  });
  it("does not repeat a failed attempt until explicitly retried", async () => {
    vi.mocked(summarizeTopics).mockRejectedValueOnce(new Error("unavailable"));
    await post(); expect(run.topicSummaryState?.status).toBe("failed");
    await post(); expect(vi.mocked(summarizeTopics)).toHaveBeenCalledTimes(1);
    await post({ retry: true }); expect(run.topicSummaryState?.status).toBe("ready");
    expect(vi.mocked(summarizeTopics)).toHaveBeenCalledTimes(2);
  });
  it("avoids a second call while another tab owns a fresh lease", async () => {
    run.topicSummaryState = { status: "running", startedAt: new Date().toISOString(), leaseId: "other", summaries: [] };
    await post({ retry: true }); expect(vi.mocked(summarizeTopics)).not.toHaveBeenCalled();
  });
  it("does not let a stale request overwrite a newer retry", async () => {
    let finishFirst: ((value: typeof summary[]) => void) | undefined;
    vi.mocked(summarizeTopics).mockImplementationOnce(() => new Promise((resolve) => { finishFirst = resolve; }));
    const first = post();
    await vi.waitFor(() => expect(finishFirst).toBeDefined());
    run.topicSummaryState!.startedAt = new Date(Date.now() - 60_000).toISOString();
    const newer = { ...summary, text: "Updated and verified." };
    vi.mocked(summarizeTopics).mockResolvedValueOnce([newer]);
    await post({ retry: true });
    finishFirst!([summary]); await first;
    expect(run.topicSummaryState?.summaries).toEqual([newer]);
  });
  it("uses no AI calls if no findings were saved", async () => {
    run.progress!.findings = [];
    expect((await post()).status).toBe(200);
    expect(vi.mocked(summarizeTopics)).not.toHaveBeenCalled();
    expect(updateRun).not.toHaveBeenCalled();
  });
  it("checks ownership before accessing a run and rejects another workspace", async () => {
    vi.mocked(getWorkspace).mockRejectedValueOnce(new Error("forbidden"));
    await post(); expect(getRun).not.toHaveBeenCalled();
    vi.mocked(getWorkspace).mockResolvedValue(workspace); run.workspaceId = "other";
    expect((await post()).status).toBe(404); expect(vi.mocked(summarizeTopics)).not.toHaveBeenCalled();
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WorkspaceRun, WorkspaceState } from "@brainstorm/shared";
import { buildModels, research, type ModelRequest } from "@brainstorm/engine";
import { getRun, updateRun, updateWorkspace, finishRun, db } from "./studio-db";
import { creditAccounting, reservedCredits } from "./studio-credits";
import { executeResearch } from "./studio-jobs";

vi.mock("@brainstorm/engine", async (original) => ({ ...await original<typeof import("@brainstorm/engine")>(), buildModels: vi.fn(), research: vi.fn() }));
vi.mock("./studio-db", () => ({ getRun: vi.fn(), updateRun: vi.fn(), updateWorkspace: vi.fn(), finishRun: vi.fn(), db: vi.fn() }));
vi.mock("./studio-credits", () => ({ creditAccounting: vi.fn(), reservedCredits: vi.fn() }));

let run: WorkspaceRun, workspace: WorkspaceState;
const good = { id: "preferred", complete: vi.fn(async (_request: ModelRequest) => "[]") }, cheap = { id: "reader", complete: vi.fn(async (_request: ModelRequest) => "[]") };
beforeEach(() => {
  vi.clearAllMocks();
  good.complete.mockResolvedValue("[]"); cheap.complete.mockResolvedValue("[]");
  vi.stubEnv("TAVILY_API_KEY", "offline-worker-test");
  workspace = WorkspaceState.parse({ id: "workspace", title: "Home servers", idea: { description: "Home servers for developers" },
    revision: 0, confirmedRevision: 0, messages: [], positions: {}, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
  run = WorkspaceRun.parse({ id: "run", workspaceId: workspace.id, revision: 0, idea: workspace.idea, mode: "full", focus: "", parentId: null,
    status: "queued", stage: "Waiting", createdAt: new Date().toISOString(), startedAt: null, finishedAt: null, cancelRequested: false,
    progress: null, result: null, error: null });
  vi.mocked(getRun).mockImplementation(async () => structuredClone(run));
  vi.mocked(updateRun).mockImplementation(async (_id, change) => { change(run); return structuredClone(run); });
  vi.mocked(updateWorkspace).mockImplementation(async (_id, change) => { change(workspace); return structuredClone(workspace); });
  vi.mocked(finishRun).mockImplementation(async (_id, report, result) => { run.progress = report; run.result = result; return result; });
  vi.mocked(buildModels).mockReturnValue({ models: { cheap, good }, report: { cheap: cheap.id, good: good.id, warnings: [] } });
  vi.mocked(creditAccounting).mockReturnValue({ reserve: vi.fn(), refund: vi.fn() });
  vi.mocked(reservedCredits).mockResolvedValue(0);
  // Focused runs may check for a prior report. No real database is used.
  vi.mocked(db).mockResolvedValue((async () => []) as never);
  vi.mocked(research).mockImplementation(async (_spec, _provider, _model, options) => ({
    report: { version: 1, questions: [], findings: [], stopReason: "no_progress", creditsReserved: 0,
      creditLimit: _provider.session().creditLimit, elapsedMs: 0, errors: [], asOf: options.now },
    extracted: { evidence: [], competitors: [], marketShape: "unknown", paraphrased: 0, degraded: null }, failed: false,
  }));
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });

describe("research worker budgets", () => {
  it.each([{ mode: "full" as const, limit: 100, researchMs: 160000 }, { mode: "focused" as const, limit: 5, researchMs: 40000 }])(
    "uses consistent source and ledger limits and reserves final reporting time for $mode runs", async ({ mode, limit, researchMs }) => {
      run.mode = mode; run.focus = mode === "focused" ? "Find server prices" : "";
      await executeResearch(run.id, async (_id, work) => work());
      expect(creditAccounting).toHaveBeenCalledWith(run.id, expect.anything(), limit);
      const request = vi.mocked(research).mock.calls[0]!;
      expect(request[1].session().creditLimit).toBe(limit);
      expect(request[3].deadlineMs).toBe(researchMs);
      expect(request[3].verifier).toBe(good);
      expect(run.result?.validation.verdict).toBe("GO_FIND_OUT");
      expect(workspace.messages).toHaveLength(1);
    },
  );
  it("saves a cautious report without starting prose generation after the full deadline", async () => {
    const work = vi.mocked(research).getMockImplementation()!;
    vi.mocked(research).mockImplementation(async (...args) => {
      const result = await work(...args);
      vi.spyOn(Date, "now").mockReturnValue(Date.parse(run.startedAt!) + 181000);
      return result;
    });
    await executeResearch(run.id, async (_id, work) => work());
    expect(good.complete).not.toHaveBeenCalled();
    expect(finishRun).toHaveBeenCalled();
    expect(run.result?.validation.verdict).toBe("GO_FIND_OUT");
  });
  it("passes verified insights to the atomic report save within the final reporting budget", async () => {
    const work = vi.mocked(research).getMockImplementation()!;
    vi.mocked(research).mockImplementation(async (...args) => {
      const result = await work(...args);
      result.report.findings.push({ id: "price", questionId: "economics", kind: "price", stance: "neutral", sourceRole: "primary",
        quote: "The home server costs INR 9000.", url: "https://supplier.example/price", retrievedAt: new Date() });
      result.report.questions.push({ id: "economics", area: "money", critical: true, question: "What does it cost?", status: "partial", searches: 1, findingIds: ["price"] });
      return result;
    });
    cheap.complete.mockImplementation(async (request) => {
      const context = JSON.parse(request.prompt) as { findings: { id: string }[]; questions: { id: string }[] };
      return JSON.stringify({ insights: [{ kind: "finding", title: "A listed server price", explanation: "The supplier lists INR 9000.",
        ideaKey: "description", findingIds: [context.findings[0]!.id], questionIds: [context.questions[0]!.id], nextCheck: "" }] });
    });
    good.complete.mockImplementation(async (request) => request.responseSchema?.name === "verified_map_insights" ? '{"accepted":[0]}' : "[]");
    await executeResearch(run.id, async (_id, work) => work());
    expect(vi.mocked(finishRun).mock.calls[0]?.[4]).toEqual([expect.objectContaining({ kind: "finding", findingIds: [expect.stringContaining("price")] })]);
    const readerSignal = cheap.complete.mock.calls[0]?.[0].signal;
    expect(readerSignal).toBeInstanceOf(AbortSignal);
    expect(good.complete.mock.calls.find(([request]) => request.responseSchema)?.[0].signal).toBe(readerSignal);
  });
});

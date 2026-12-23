import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { WorkspaceRun } from "@brainstorm/shared";
import * as engine from "@brainstorm/engine";
import { db, digest, createWorkspace, getWorkspace, updateWorkspace, snapshot, insertRun, requestStop, updateRun, getRun } from "./studio-db";
import { creditAccounting, reservedCredits } from "./studio-credits";
import { executeResearch } from "./studio-jobs";
import { editIdea, sendMessage } from "./studio-service";

const connection = process.env.STUDIO_TEST_DATABASE_URL;
const local = connection && new URL(connection).protocol === "mysql:" && ["localhost", "127.0.0.1"].includes(new URL(connection).hostname);
describe.runIf(Boolean(local))("workspace persistence and background research (local MySQL / TiDB dialect)", () => {
  const owner = digest(`studio-test-${randomUUID()}`), workspaceIds: string[] = [], creditKeys: string[] = [];
  beforeAll(() => { vi.stubEnv("DATABASE_URL", connection!); });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
  afterAll(async () => {
    const sql = await db();
    for (const id of workspaceIds) {
      await sql`DELETE FROM studio_credit_reservations WHERE run_id IN (SELECT id FROM studio_runs WHERE workspace_id=${id})`;
      await sql`DELETE FROM studio_runs WHERE workspace_id=${id}`;
      await sql`DELETE FROM studio_workspaces WHERE id=${id} AND owner=${owner}`;
    }
    for (const key of creditKeys) await sql`DELETE FROM studio_credit_ledger WHERE key_hash=${digest(key)}`;
    await sql.end({ timeout: 2 }); vi.unstubAllEnvs();
  });
  async function workspace() {
    const state = await createWorkspace(owner); workspaceIds.push(state.id); return state;
  }
  async function run(workspaceId: string, mode: "full" | "focused" = "full") {
    return insertRun(WorkspaceRun.parse({ id: randomUUID(), workspaceId, revision: 0, idea: { description: "A tutoring service" }, mode,
      focus: mode === "focused" ? "Find tutoring prices in India" : "", parentId: null, status: "queued", stage: "Waiting", createdAt: new Date().toISOString(),
      startedAt: null, finishedAt: null, cancelRequested: false, progress: null, result: null, error: null }), owner);
  }
  function fakeModel() {
    const model = new engine.FakeModel({ "Check candidate passages": '{"accepted":[0]}', "Select numbered passages": JSON.stringify({ findings: [{
      passageIds: ["p0_0"], kind: "price", stance: "neutral", sourceRole: "primary", subject: "Acme",
      company: null, reportedDate: null, amount: null, currency: null, investors: [],
    }] }) }, "[]");
    vi.spyOn(engine, "buildModels").mockReturnValue({ models: { cheap: model, good: model }, report: { cheap: "fake", good: "fake", warnings: [] } });
    return model;
  }
  function fakeWeb(limit = 1000) {
    const key = `studio-test-${randomUUID()}`; creditKeys.push(key); vi.stubEnv("TAVILY_API_KEY", key);
    const http = vi.fn<typeof fetch>(async (input) => {
      if (String(input).endsWith("/usage")) return Response.json({ account: { current_plan: "free", plan_usage: 0, plan_limit: limit, paygo_usage: 0, paygo_limit: 0 }, key: { usage: 0, limit: null } });
      return Response.json({ results: [{ url: "https://acme.example/pricing", content: "Acme offers tutoring for INR 500 per lesson.", raw_content: "Acme offers tutoring for INR 500 per lesson." }], usage: { credits: 1 } });
    });
    vi.stubGlobal("fetch", http); return { key, http };
  }
  it("restores saved work and refuses a different anonymous owner", async () => {
    const state = await workspace();
    await updateWorkspace(state.id, (current) => { current.title = "Tutoring"; }, owner);
    expect((await snapshot(state.id, owner)).workspace.title).toBe("Tutoring");
    await expect(getWorkspace(state.id, digest("someone-else"))).rejects.toMatchObject({ status: 404 });
  });
  it("merges simultaneous writes and rejects stale card edits", async () => {
    const state = await workspace();
    await Promise.all([updateWorkspace(state.id, (current) => { current.positions.first = { x: 1, y: 2 }; }, owner),
      updateWorkspace(state.id, (current) => { current.positions.second = { x: 3, y: 4 }; }, owner)]);
    expect(Object.keys((await getWorkspace(state.id, owner)).positions)).toEqual(expect.arrayContaining(["first", "second"]));
    await updateWorkspace(state.id, (current) => editIdea(current, 0, "customer", "Students"), owner);
    await expect(updateWorkspace(state.id, (current) => editIdea(current, 0, "problem", "Homework"), owner)).rejects.toMatchObject({ status: 409 });
    expect((await getWorkspace(state.id, owner)).messages[0]?.kind).toBe("edit");
  });
  it("makes message retries idempotent without calling any research API", async () => {
    const state = await workspace();
    const model = new engine.FakeModel({}, JSON.stringify({ paragraphs: [{ kind: "question", text: "Who do you imagine using this?" }] }));
    vi.spyOn(engine, "buildModels").mockReturnValue({ models: { cheap: model, good: model }, report: { cheap: "fake", good: "fake", warnings: [] } });
    const http = vi.fn<typeof fetch>(); vi.stubGlobal("fetch", http);
    const input = { id: randomUUID(), text: "A tutoring service" };
    await sendMessage(owner, state.id, input); await sendMessage(owner, state.id, input);
    const saved = await getWorkspace(state.id, owner);
    expect(saved.messages).toHaveLength(2); expect(model.calls).toHaveLength(1); expect(http).not.toHaveBeenCalled();
  });
  it("queues follow-ups and stops a waiting request without starting it", async () => {
    const state = await workspace(), first = await run(state.id), second = await run(state.id, "focused");
    expect(first.status).toBe("queued"); expect(second.status).toBe("waiting");
    expect((await requestStop(second.id, owner)).status).toBe("cancelled");
    expect((await requestStop(first.id, owner)).status).toBe("cancelled");
  });
  it("reserves credits transactionally across concurrent callers and caches balance checks", async () => {
    const state = await workspace(), job = await run(state.id);
    const { key, http } = fakeWeb(3), account = creditAccounting(job.id, key, 5, http);
    const attempts = await Promise.allSettled(Array.from({ length: 4 }, () => account.reserve(1, new AbortController().signal)));
    expect(attempts.filter((attempt) => attempt.status === "fulfilled")).toHaveLength(3);
    expect(attempts.find((attempt) => attempt.status === "rejected")).toMatchObject({ reason: { reason: "monthly_limit" } });
    expect(await reservedCredits(job.id)).toBe(3); expect(http).toHaveBeenCalledTimes(1);
  });
  it("finishes a background run without a connected browser and replays it without repeating searches", async () => {
    const state = await workspace(), job = await run(state.id); fakeModel(); const { http } = fakeWeb();
    const cache = new Map<string, unknown>();
    const checkpoint: engine.ResearchCheckpoint = async (name, work) => {
      if (!cache.has(name)) cache.set(name, JSON.parse(JSON.stringify(await work())));
      return JSON.parse(JSON.stringify(cache.get(name)));
    };
    await executeResearch(job.id, checkpoint);
    const saved = await getRun(job.id), count = http.mock.calls.length;
    expect(saved.result?.validation.verdict).toBe("GO_FIND_OUT"); expect(saved.progress?.findings.length).toBeGreaterThan(0);
    expect(saved.progress!.creditsReserved).toBeLessThanOrEqual(100);
    expect(saved.progress?.stopReason).toBe("no_progress");
    await executeResearch(job.id, checkpoint);
    expect(http).toHaveBeenCalledTimes(count);
    expect((await getWorkspace(state.id, owner)).messages.filter((message) => message.id === `result-${job.id}`)).toHaveLength(1);
  });
  it("keeps checked findings when stopped between research checkpoints", async () => {
    const state = await workspace(), job = await run(state.id); fakeModel(); fakeWeb();
    const checkpoint: engine.ResearchCheckpoint = async (name, work) => {
      const result = await work();
      if (name === "research-v2-check-prices-0") await requestStop(job.id, owner);
      return result;
    };
    await executeResearch(job.id, checkpoint);
    const saved = await getRun(job.id);
    expect(saved.status).toBe("cancelled"); expect(saved.progress?.findings.length).toBeGreaterThan(0); expect(saved.result).toBeNull();
  });
  it("enforces the smaller focused-search allowance", async () => {
    const state = await workspace(), job = await run(state.id, "focused"); fakeModel(); fakeWeb();
    await executeResearch(job.id, async (_name, work) => work());
    const saved = await getRun(job.id);
    expect(saved.progress?.creditLimit).toBe(5); expect(await reservedCredits(job.id)).toBeLessThanOrEqual(5);
    expect(saved.progress?.questions).toHaveLength(1);
  });
});

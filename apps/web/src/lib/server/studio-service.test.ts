import { beforeEach, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { WorkspaceRun, WorkspaceState, interviewProgress } from "@brainstorm/shared";
import { buildModels, converse } from "@brainstorm/engine";
import { snapshot, updateWorkspace } from "./studio-db";
import { sendMessage } from "./studio-service";

vi.mock("@brainstorm/engine", () => ({ buildModels: vi.fn(), converse: vi.fn() }));
vi.mock("./studio-jobs", () => ({ dispatchResearch: vi.fn(), markResearchFailed: vi.fn() }));
vi.mock("./studio-db", () => ({
  snapshot: vi.fn(), updateWorkspace: vi.fn(), getWorkspace: vi.fn(), researchConfigured: vi.fn(), insertRun: vi.fn(),
  StudioError: class extends Error { constructor(readonly status: number, message: string) { super(message); } },
}));

let saved: WorkspaceState;
let runs: WorkspaceRun[];
const input = () => ({ id: randomUUID(), text: "Home servers for developers" });
function fillTurns(count: number) {
  for (let i = 0; i < count; i++) {
    const id = randomUUID();
    saved.messages.push({ id, role: "user", kind: "conversation", text: `Detail ${i}`, citations: [], createdAt: new Date().toISOString() },
      { id: `reply-${id}-0`, role: "assistant", kind: "conversation", text: `Reply ${i}`, citations: [], createdAt: new Date().toISOString() });
  }
}
beforeEach(() => {
  vi.resetAllMocks();
  saved = WorkspaceState.parse({ id: randomUUID(), title: "Untitled idea", idea: {}, revision: 0, confirmedRevision: null,
    messages: [], positions: {}, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
  runs = [];
  vi.mocked(snapshot).mockImplementation(async () => ({ workspace: structuredClone(saved), runs: structuredClone(runs), researchAvailable: false }));
  vi.mocked(updateWorkspace).mockImplementation(async (_id, change) => {
    const next = structuredClone(saved); change(next); saved = next; return structuredClone(next);
  });
  vi.mocked(buildModels).mockReturnValue({ models: { cheap: { id: "fake", complete: vi.fn() }, good: { id: "fake", complete: vi.fn() } },
    report: { cheap: "fake", good: "fake", warnings: [] } });
  vi.mocked(converse).mockImplementation(async (state) => ({ idea: state.idea,
    interview: { ...state.interview, stage: interviewProgress(state).turns >= 15 ? "review" : "collecting" },
    paragraphs: [{ kind: "conversation", text: "A specific next reply", citations: [] }], researchQuestion: null }));
});

describe("interview limits in the message endpoint", () => {
  it("refuses a 16th user turn before saving it or calling Gemini", async () => {
    fillTurns(15);
    await expect(sendMessage("owner", saved.id, input())).rejects.toMatchObject({ status: 409 });
    expect(interviewProgress(saved).turns).toBe(15); expect(converse).not.toHaveBeenCalled();
  });
  it("saves the 15th reply and its review state", async () => {
    fillTurns(14); await sendMessage("owner", saved.id, input());
    expect(interviewProgress(saved).turns).toBe(15); expect(saved.interview.stage).toBe("review");
    expect(saved.pendingMessage).toBeNull();
  });
  it("retries a failed final reply using the same message ID, even after reload", async () => {
    fillTurns(14); const final = input();
    vi.mocked(converse).mockRejectedValueOnce(new Error("provider unavailable"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await expect(sendMessage("owner", saved.id, final)).rejects.toMatchObject({ status: 503 });
      expect(interviewProgress(saved).turns).toBe(15); expect(saved.pendingMessage).toBeNull();
      await sendMessage("owner", saved.id, final);
      expect(saved.messages.filter((message) => message.id === final.id)).toHaveLength(1);
      expect(saved.messages.filter((message) => message.id.startsWith(`reply-${final.id}-`))).toHaveLength(1);
      await sendMessage("owner", saved.id, final);
      expect(converse).toHaveBeenCalledTimes(2);
    } finally { log.mockRestore(); }
  });
  it("keeps early review optional before 15 turns", async () => {
    saved.interview.stage = "review";
    await sendMessage("owner", saved.id, input());
    expect(converse).toHaveBeenCalledOnce(); expect(interviewProgress(saved).closed).toBe(false);
  });
  it("keeps discussion available after research has started", async () => {
    fillTurns(15); saved.interview.stage = "review";
    runs = [WorkspaceRun.parse({ id: randomUUID(), workspaceId: saved.id, revision: 0, idea: {}, mode: "full", focus: "", parentId: null,
      status: "running", stage: "Checking", createdAt: new Date().toISOString(), startedAt: null, finishedAt: null,
      cancelRequested: false, progress: null, result: null, error: null })];
    await sendMessage("owner", saved.id, input()); expect(converse).toHaveBeenCalledOnce();
  });
  it("keeps the longer model call protected from a second request at 45 seconds", async () => {
    const pending = input(); saved.pendingMessage = pending.id;
    saved.messages.push({ ...pending, role: "user", kind: "conversation", citations: [], createdAt: new Date(Date.now() - 45_000).toISOString() });
    await expect(sendMessage("owner", saved.id, input())).rejects.toMatchObject({ status: 409 });
    expect(converse).not.toHaveBeenCalled(); expect(saved.messages).toHaveLength(1);
  });
  it("protects a fresh retry even when the original message was saved a long time ago", async () => {
    const pending = input(); saved.pendingMessage = pending.id; saved.pendingSince = new Date().toISOString();
    saved.messages.push({ ...pending, role: "user", kind: "conversation", citations: [], createdAt: "2026-01-01" });
    await expect(sendMessage("owner", saved.id, pending)).rejects.toMatchObject({ status: 409 });
    expect(converse).not.toHaveBeenCalled();
  });
  it("preserves direct card edits made while a reply is being prepared", async () => {
    vi.mocked(converse).mockImplementationOnce(async (state) => {
      saved.idea.customer = "Business owners"; saved.revision++;
      return { idea: { ...state.idea, customer: "Developers" }, interview: state.interview,
        paragraphs: [{ kind: "conversation", text: "Next reply", citations: [] }], researchQuestion: null };
    });
    await sendMessage("owner", saved.id, input()); expect(saved.idea.customer).toBe("Business owners");
  });
});

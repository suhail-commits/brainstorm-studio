import { randomUUID } from "node:crypto";
import { buildModels, converse } from "@brainstorm/engine";
import { CARD_LABEL, WorkspaceRun, WorkspaceIdea, interviewProgress, type MessageInput, type WorkspaceState } from "@brainstorm/shared";
import { getWorkspace, updateWorkspace, snapshot, researchConfigured, insertRun, StudioError } from "./studio-db";
import { dispatchResearch, markResearchFailed } from "./studio-jobs";

export async function startResearch(owner: string, workspaceId: string,
  input: { id: string; revision: number; mode: "full" | "focused"; focus: string; focusQuestionId?: string }) {
  if (!researchConfigured()) throw new StudioError(503, "Background research isn’t connected yet. Configure Inngest, Tavily and the AI provider in the server settings.");
  const state = await getWorkspace(workspaceId, owner);
  if (!state.idea.description.trim()) throw new StudioError(400, "Describe your idea first.");
  if (input.mode === "focused" && !input.focus.trim()) throw new StudioError(400, "What would you like us to research?");
  if (input.focusQuestionId) {
    const previous = await snapshot(workspaceId, owner);
    if (input.mode !== "focused" || !previous.runs.some((run) => run.revision === input.revision &&
      run.result?.dossier.research?.questions.some((question) => question.id === input.focusQuestionId))) {
      throw new StudioError(400, "Choose a research question from the current idea version.");
    }
  }
  const run = WorkspaceRun.parse({ ...input, workspaceId, idea: state.idea, parentId: null,
    status: "queued", stage: "Waiting to start", createdAt: new Date().toISOString(), startedAt: null,
    finishedAt: null, cancelRequested: false, progress: null, result: null, error: null });
  const saved = await insertRun(run, owner);
  try { await dispatchResearch(saved); } catch {
    await markResearchFailed(saved.id);
    throw new StudioError(503, "The background service couldn’t start this research. Your conversation is saved. Please try again.");
  }
  return saved;
}

export async function sendMessage(owner: string, workspaceId: string, input: ReturnType<typeof MessageInput.parse>) {
  const before = await snapshot(workspaceId, owner);
  let claimed = false;
  const state = await updateWorkspace(workspaceId, (current) => {
    const previous = current.messages.find((message) => message.id === input.id);
    if (previous && previous.text !== input.text) throw new StudioError(409, "That message was already saved with different text.");
    if (current.messages.some((message) => message.id.startsWith(`reply-${input.id}-`))) return;
    if (!previous && interviewProgress(current, before.runs.length > 0).closed) {
      throw new StudioError(409, "The interview is complete. Edit your idea summary and review it before research.");
    }
    const pending = current.messages.find((message) => message.id === current.pendingMessage);
    if (current.pendingMessage && pending && Date.now() - Date.parse(current.pendingSince ?? pending.createdAt) < 65_000) throw new StudioError(409, "Please wait for the current reply.");
    if (!current.messages.some((message) => message.id === input.id)) current.messages.push({
      id: input.id, role: "user", kind: "conversation", text: input.text, card: input.card,
      citations: [], createdAt: new Date().toISOString(),
    });
    current.pendingMessage = input.id; current.pendingSince = new Date().toISOString(); claimed = true;
  }, owner);
  if (!claimed) return snapshot(workspaceId, owner);
  try {
    const { models, report } = buildModels();
    if (report.cheap === "unconfigured") throw new StudioError(503, "The conversation needs the AI provider connection in the server settings.");
    const response = await converse(state, before.runs, input.text, models.cheap);
    const updated = await updateWorkspace(workspaceId, (current) => {
      if (current.pendingMessage !== input.id || current.pendingSince !== state.pendingSince) throw new StudioError(409, "Another reply replaced this request. Reload the conversation.");
      // A direct card edit made during the reply takes precedence over older model context.
      if (current.revision === state.revision && JSON.stringify(current.idea) !== JSON.stringify(response.idea)) {
        current.idea = response.idea; current.revision++; current.confirmedRevision = null;
        if (current.title === "Untitled idea") current.title = response.idea.description.slice(0, 65);
      }
      current.interview = { ...response.interview, unknowns: response.interview.unknowns.filter((key) => !current.idea[key]) };
      response.paragraphs.forEach((paragraph, index) => {
        current.messages.push({ ...paragraph, id: `reply-${input.id}-${index}`, role: "assistant", createdAt: new Date().toISOString() });
      });
      current.pendingMessage = null; current.pendingSince = null;
    }, owner);
    if (response.researchQuestion) {
      try {
        await startResearch(owner, workspaceId, { id: randomUUID(), revision: updated.revision,
          mode: before.runs.some((run) => run.revision === updated.revision && run.result) ? "focused" : "full",
          focus: response.researchQuestion });
      } catch (error) {
        await updateWorkspace(workspaceId, (current) => {
          current.messages.push({ id: `research-error-${input.id}`, role: "system", kind: "conversation", citations: [],
            text: error instanceof StudioError ? error.message : "Research couldn’t start. Your conversation is saved.", createdAt: new Date().toISOString() });
        }, owner);
      }
    }
    return snapshot(workspaceId, owner);
  } catch (error) {
    await updateWorkspace(workspaceId, (current) => {
      if (current.pendingMessage === input.id && current.pendingSince === state.pendingSince) { current.pendingMessage = null; current.pendingSince = null; }
    }, owner);
    if (error instanceof StudioError) throw error;
    console.error("Workspace assistant failed:", error instanceof Error ? `${error.name}: ${error.message}` : "unknown error");
    throw new StudioError(503, "The assistant couldn’t reply. Your message is saved; please try again.");
  }
}
export function editIdea(current: WorkspaceState, revision: number, key: keyof WorkspaceState["idea"], value: string) {
  if (current.revision !== revision) throw new StudioError(409, "The idea changed in another view. Reload the latest version and try again.");
  const idea = WorkspaceIdea.parse({ ...current.idea, [key]: value });
  if (idea[key] === current.idea[key]) return;
  current.idea = idea; current.revision++; current.confirmedRevision = null;
  current.interview.unknowns = current.interview.unknowns.filter((key) => !idea[key]);
  current.messages.push({ id: randomUUID(), role: "system", kind: "edit", citations: [], createdAt: new Date().toISOString(),
    text: `${CARD_LABEL[key]} updated${value ? `: ${value}` : "; left open"}.`, card: key });
}

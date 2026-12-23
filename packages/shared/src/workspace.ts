import { z } from "zod";
import { Dossier, Validation } from "./dossier.js";
import { ResearchReport } from "./research.js";
import { TopicSummaryState } from "./research-topics.js";

export const IdeaCardKey = z.enum(["description", "customer", "problem", "approach", "location", "alternative"]);
export type IdeaCardKey = z.infer<typeof IdeaCardKey>;
export const WorkspaceIdea = z.object({
  description: z.string().max(4000).default(""),
  customer: z.string().max(1000).default(""),
  problem: z.string().max(1000).default(""),
  approach: z.string().max(1000).default(""),
  location: z.string().max(500).default(""),
  alternative: z.string().max(1000).default(""),
});
export type WorkspaceIdea = z.infer<typeof WorkspaceIdea>;
export function sameWorkspaceIdea(left: WorkspaceIdea, right: WorkspaceIdea): boolean {
  return (Object.keys(WorkspaceIdea.shape) as (keyof WorkspaceIdea)[]).every((key) => left[key] === right[key]);
}
export const IdeaPresentation = z.object({
  status: z.enum(["running", "ready", "partial", "failed"]), source: WorkspaceIdea,
  summaries: WorkspaceIdea, startedAt: z.string(), leaseId: z.string().optional(),
});
export type IdeaPresentation = z.infer<typeof IdeaPresentation>;
export const ChatCitation = z.object({ id: z.string(), url: z.string().url(), quote: z.string() });
export const WorkspaceMessage = z.object({
  id: z.string(), role: z.enum(["user", "assistant", "system"]),
  kind: z.enum(["conversation", "suggestion", "finding", "edit", "result"]),
  text: z.string(), citations: z.array(ChatCitation).default([]), createdAt: z.string(),
  card: IdeaCardKey.optional(),
});
export type WorkspaceMessage = z.infer<typeof WorkspaceMessage>;
export const INTERVIEW_REPLY_LIMIT = 15;
export const WorkspaceInterview = z.object({
  stage: z.enum(["collecting", "review"]).default("collecting"),
  unknowns: z.array(IdeaCardKey).default([]),
  askedQuestions: z.array(z.string()).default([]),
  lastTopic: IdeaCardKey.nullable().default(null),
});
export type WorkspaceInterview = z.infer<typeof WorkspaceInterview>;
export const MapInsight = z.object({
  id: z.string().min(1), kind: z.enum(["finding", "blocker", "concern"]),
  title: z.string().min(1).max(100), explanation: z.string().min(1).max(700),
  ideaKey: IdeaCardKey, findingIds: z.array(z.string()).max(8), questionIds: z.array(z.string()).max(4),
  nextCheck: z.string().max(300),
});
export type MapInsight = z.infer<typeof MapInsight>;
export const InsightResolution = z.object({
  runId: z.string(), insightId: z.string(), explanation: z.string().trim().min(1).max(1500), addressedAt: z.string(),
});
export type InsightResolution = z.infer<typeof InsightResolution>;
export const InsightResolutionInput = z.object({ runId: z.string().min(1), insightId: z.string().min(1),
  action: z.enum(["address", "reopen"]), explanation: z.string().trim().max(1500).optional() });
export const WorkspaceState = z.object({
  id: z.string(), title: z.string(), idea: WorkspaceIdea,
  revision: z.number().int(), confirmedRevision: z.number().int().nullable(),
  messages: z.array(WorkspaceMessage),
  positions: z.record(z.object({ x: z.number().finite(), y: z.number().finite() })),
  createdAt: z.string(), updatedAt: z.string(),
  pendingMessage: z.string().nullable().default(null),
  pendingSince: z.string().nullable().default(null),
  interview: WorkspaceInterview.default({}),
  insightResolutions: z.record(InsightResolution).optional(),
  ideaPresentation: IdeaPresentation.optional(),
});
export type WorkspaceState = z.infer<typeof WorkspaceState>;
/** Count saved user turns once, including failures, but allow retries of their IDs. */
export function interviewProgress(state: WorkspaceState, hasResearch = false) {
  const users = state.messages.filter((message) => message.role === "user");
  const turns = new Set(users.map((message) => message.id)).size;
  const lastUser = users.at(-1);
  const unanswered = lastUser && !state.messages.some((message) => message.id.startsWith(`reply-${lastUser.id}-`)) ? lastUser : null;
  return { turns, limit: INTERVIEW_REPLY_LIMIT, unanswered,
    closed: !hasResearch && turns >= INTERVIEW_REPLY_LIMIT,
    reviewing: !hasResearch && (state.interview.stage === "review" || turns >= INTERVIEW_REPLY_LIMIT) };
}
export const WorkspaceRun = z.object({
  id: z.string(), workspaceId: z.string(), revision: z.number().int(), idea: WorkspaceIdea,
  mode: z.enum(["full", "focused"]), focus: z.string(), parentId: z.string().nullable(),
  focusQuestionId: z.string().max(120).optional(),
  status: z.enum(["waiting", "queued", "running", "complete", "partial", "cancelled", "failed"]),
  stage: z.string(), createdAt: z.string(), startedAt: z.string().nullable(), finishedAt: z.string().nullable(),
  cancelRequested: z.boolean(), progress: ResearchReport.nullable(), error: z.string().nullable(),
  result: z.object({ validation: Validation, dossier: Dossier }).nullable(),
  mapInsights: z.array(MapInsight).max(7).optional(),
  topicSummaryState: TopicSummaryState.optional(),
});
export type WorkspaceRun = z.infer<typeof WorkspaceRun>;
export const WorkspaceSnapshot = z.object({ workspace: WorkspaceState, runs: z.array(WorkspaceRun), researchAvailable: z.boolean() });
export type WorkspaceSnapshot = z.infer<typeof WorkspaceSnapshot>;
export const MessageInput = z.object({
  id: z.string().uuid(), text: z.string().trim().min(1).max(8000), card: IdeaCardKey.optional(),
});
export const IdeaEditInput = z.object({ revision: z.number().int(), key: IdeaCardKey, value: z.string().trim().max(4000) });
export const RunInputSchema = z.object({
  id: z.string().uuid(), revision: z.number().int(), mode: z.enum(["full", "focused"]),
  focus: z.string().trim().max(1000).default(""),
  focusQuestionId: z.string().min(1).max(120).optional(),
});

export const CARD_LABEL: Record<IdeaCardKey, string> = {
  description: "Your idea", customer: "Who it helps", problem: "The problem",
  approach: "Your approach", location: "Where",
  alternative: "Current alternatives",
};
export function ideaText(idea: WorkspaceIdea): string {
  return Object.entries(idea).filter(([, value]) => value.trim())
    .map(([key, value]) => `${CARD_LABEL[key as IdeaCardKey]}: ${value}`).join("\n");
}
export function isActiveRun(run: Pick<WorkspaceRun, "status">): boolean {
  return run.status === "waiting" || run.status === "queued" || run.status === "running";
}

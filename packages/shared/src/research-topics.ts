import { z } from "zod";
import type { ResearchFinding, ResearchQuestion, ResearchReport } from "./research.js";

export const ResearchTopicId = z.enum(["alternatives", "customer_need", "economics", "funding", "delivery", "failures", "market", "other"]);
export type ResearchTopicId = z.infer<typeof ResearchTopicId>;
export const RESEARCH_TOPICS: { id: ResearchTopicId; label: string }[] = [
  { id: "alternatives", label: "Competition" }, { id: "customer_need", label: "Customers" },
  { id: "economics", label: "Prices and costs" }, { id: "funding", label: "Funding and valuation" },
  { id: "market", label: "Market size and trends" },
  { id: "delivery", label: "Making it work" }, { id: "failures", label: "Challenges" },
];
export const TopicSummary = z.object({ topic: ResearchTopicId, text: z.string().trim().min(1).max(600), findingIds: z.array(z.string()).min(1).max(12) });
export type TopicSummary = z.infer<typeof TopicSummary>;
export const TopicSummaryState = z.object({ status: z.enum(["running", "ready", "failed"]), startedAt: z.string(),
  leaseId: z.string().optional(), summaries: z.array(TopicSummary).max(8) });
export type TopicSummaryState = z.infer<typeof TopicSummaryState>;

const areaFallback: Record<ResearchQuestion["area"], ResearchTopicId> = {
  competition: "alternatives", customers: "customer_need", money: "economics", practicality: "delivery", market: "market",
};
export function topicForQuestion(question: ResearchQuestion): ResearchTopicId {
  return RESEARCH_TOPICS.find(({ id }) => question.id === id || question.id.endsWith(`_${id}`))?.id ?? areaFallback[question.area];
}
export function groupResearch(report?: ResearchReport | null) {
  const groups = [...RESEARCH_TOPICS, { id: "other" as const, label: "Other research" }].map((topic) => ({
    ...topic, questions: [] as ResearchQuestion[], findings: [] as ResearchFinding[],
  }));
  for (const question of report?.questions ?? []) groups.find((group) => group.id === topicForQuestion(question))!.questions.push(question);
  for (const finding of report?.findings ?? []) {
    const matched = (report?.questions ?? []).filter((question) => question.id === finding.questionId || question.findingIds.includes(finding.id));
    const group = groups.find((item) => item.id === (matched.length ? topicForQuestion(matched[0]!) : "other"))!;
    if (!group.findings.some((item) => item.id === finding.id)) group.findings.push(finding);
  }
  return groups.filter((group) => group.id !== "other" || group.findings.length || group.questions.length);
}

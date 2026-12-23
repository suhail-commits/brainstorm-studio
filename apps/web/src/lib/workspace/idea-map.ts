import { CARD_LABEL, isActiveRun, groupResearch, type ResearchTopicId, type IdeaCardKey, type WorkspaceIdea, type WorkspaceRun, type MapInsight, type InsightResolution, type ResearchFinding } from "@brainstorm/shared";
import { mapPositionId } from "./workspace-layout";

export const AREA_LABEL = { competition: "Competition", customers: "Customers", money: "Money and funding", practicality: "Making it work", market: "Market size and trends" } as const;
export interface MapCard { id: string; label: string; text: string; x: number; y: number; kind: "idea" | "research" | "finding" | "blocker" | "concern"; key?: IdeaCardKey; area?: keyof typeof AREA_LABEL; topic?: ResearchTopicId; count?: number; parentId?: string; insight?: MapInsight; addressed?: InsightResolution; source?: ResearchFinding }
const PLACEMENT: Record<IdeaCardKey, { x: number; y: number }> = {
  description: { x: 0, y: 0 }, customer: { x: -390, y: -285 }, problem: { x: 390, y: -285 },
  approach: { x: -390, y: 285 }, location: { x: 390, y: 285 }, alternative: { x: 0, y: 560 },
};
const DIRECTIONS = [[1, 0], [0, 1], [-1, 0], [0, -1], [.707, .707], [-.707, .707], [-.707, -.707], [.707, -.707]] as const;

/** Place each new research card near its parent without overlapping any default card. */
type Point = { x: number; y: number };
const available = (point: Point, occupied: readonly Point[]) => occupied.every((card) => Math.abs(card.x - point.x) >= 320 || Math.abs(card.y - point.y) >= 250);
function clusterPosition(parent: Point, occupied: readonly Point[]) {
  const directions = [...DIRECTIONS].sort((a, b) => (b[0] * parent.x / 390 + b[1] * parent.y / 285) - (a[0] * parent.x / 390 + a[1] * parent.y / 285));
  for (let radius = 1; ; radius++) for (const [dx, dy] of directions) {
    const point = { x: parent.x + Math.round(dx * 360 * radius), y: parent.y + Math.round(dy * 280 * radius) };
    if (available(point, occupied)) return point;
  }
}
export function ideaMap(idea: WorkspaceIdea, run?: WorkspaceRun | null, resolutions: Record<string, InsightResolution> = {}, displayIdea: WorkspaceIdea = idea,
  positions: Record<string, Point> = {}): MapCard[] {
  const report = run?.result?.dossier.research ?? run?.progress;
  const groups = run ? groupResearch(report) : [];
  const obstacles = run && !isActiveRun(run) ? run.mapInsights?.filter((item) => item.kind !== "finding") ?? [] : [];
  const keys = (Object.keys(CARD_LABEL) as IdeaCardKey[]).filter((key) => key === "description" || idea[key].trim());
  const ids = [...keys, ...groups.map((group) => `topic-${group.id}`), ...obstacles.map((item) => `${run!.id}:${item.id}`)];
  const occupied: Point[] = ids.flatMap((id) => positions[mapPositionId(id)] ? [positions[mapPositionId(id)]!] : []);
  const positionFor = (id: string, preferred: Point, aroundParent: boolean) => {
    const saved = positions[mapPositionId(id)];
    if (saved) return saved;
    const point = !aroundParent && available(preferred, occupied) ? preferred : clusterPosition(preferred, occupied);
    occupied.push(point); return point;
  };
  const cards: MapCard[] = keys.map((key) => ({ id: key, key, label: CARD_LABEL[key], text: displayIdea[key] || idea[key], kind: "idea", ...positionFor(key, PLACEMENT[key], false) }));
  if (run) {
    const targets: Record<ResearchTopicId, IdeaCardKey> = { alternatives: "alternative", customer_need: "customer", economics: "approach",
      market: "description", funding: "description", delivery: "approach", failures: "description", other: "description" };
    for (const group of groups) {
      const parent = cards.find((card) => card.key === targets[group.id]) ?? cards[0]!;
      const { x, y } = positionFor(`topic-${group.id}`, parent, true);
      const summary = run.topicSummaryState?.summaries.find((item) => item.topic === group.id);
      const text = summary?.text ?? (group.findings.length ? group.findings[0]!.quote : isActiveRun(run) ? "Checking sources" : "Unknown — no verified findings yet.");
      cards.push({ id: `topic-${group.id}`, topic: group.id, label: group.label, kind: "research", count: group.findings.length,
        source: !summary ? group.findings[0] : undefined, text, parentId: parent.id, x, y });
    }
    for (const insight of obstacles) {
      const parent = cards.find((card) => card.key === insight.ideaKey) ?? cards[0]!;
      const id = `${run.id}:${insight.id}`;
      const { x, y } = positionFor(id, parent, true);
      const resolution = resolutions[id];
      const addressed = resolution?.runId === run.id && resolution.insightId === insight.id ? resolution : undefined;
      cards.push({ id, parentId: parent.id, insight, addressed, kind: insight.kind, label: insight.title,
        source: report?.findings.find((finding) => insight.findingIds.includes(finding.id)), text: insight.explanation, x, y });
    }
  }
  return cards;
}
export function researchOutdated(revision: number, run?: WorkspaceRun | null): boolean { return Boolean(run && run.revision !== revision); }

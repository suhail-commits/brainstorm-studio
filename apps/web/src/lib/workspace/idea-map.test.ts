import { describe, expect, it } from "vitest";
import { WorkspaceIdea, WorkspaceRun, WorkspaceState, groupResearch } from "@brainstorm/shared";
import { ideaMap, researchOutdated } from "./idea-map";
import { fitMapCamera } from "./workspace-layout";

describe("growing idea map", () => {
  it("starts with one card instead of an invented completed investigation", () => {
    expect(ideaMap(WorkspaceIdea.parse({})).map((card) => card.id)).toEqual(["description"]);
  });
  it("grows only from supplied details and keeps existing positions stable", () => {
    const initial = ideaMap(WorkspaceIdea.parse({ description: "A local service" }));
    const next = ideaMap(WorkspaceIdea.parse({ description: "A local service", customer: "Students", problem: "Moving furniture" }));
    expect(next.map((card) => card.id)).toEqual(["description", "customer", "problem"]);
    expect(next[0]).toEqual(initial[0]);
    expect(next.some((card) => card.id === "approach")).toBe(false);
  });
  it("uses revised card text for display without changing saved idea fields", () => {
    const original = WorkspaceIdea.parse({ description: "i sell servers", customer: "like developers" });
    const display = WorkspaceIdea.parse({ ...original, description: "Selling small servers.", customer: "Developers." });
    const cards = ideaMap(original, null, {}, display);
    expect(cards.find((card) => card.key === "customer")?.text).toBe("Developers.");
    expect(original.customer).toBe("like developers");
    expect(cards.some((card) => card.key === "approach")).toBe(false);
  });
  it("does not describe an unchecked area as a finding", () => {
    const run = WorkspaceRun.parse({ id: "run", workspaceId: "idea", revision: 1, idea: {}, mode: "full", focus: "", parentId: null,
      status: "running", stage: "Checking", createdAt: "2026-11-02", startedAt: null, finishedAt: null,
      cancelRequested: false, progress: null, error: null, result: null });
    const cards = ideaMap(WorkspaceIdea.parse({}), run).filter((card) => card.kind === "research");
    expect(cards).toHaveLength(7); expect(cards.every((card) => card.count === 0 && card.text === "Checking sources")).toBe(true);
    expect(researchOutdated(2, run)).toBe(true); expect(researchOutdated(1, run)).toBe(false);
  });
  it("shows summarized current alternatives as an optional idea card", () => {
    const cards = ideaMap(WorkspaceIdea.parse({ description: "Small servers", alternative: "Rented cloud servers and existing PCs" }));
    const alternative = cards.find((card) => card.id === "alternative");
    expect(alternative?.kind).toBe("idea"); expect(alternative?.text).toContain("cloud servers");
    expect(Number.isFinite(alternative?.x)).toBe(true); expect(Number.isFinite(alternative?.y)).toBe(true);
  });
  const savedRun = () => WorkspaceRun.parse({ id: "run", workspaceId: "idea", revision: 1, idea: { description: "Servers", approach: "Built-in UPS" },
    mode: "full", focus: "", parentId: null, status: "partial", stage: "Done", createdAt: "2026-11-03", startedAt: null, finishedAt: null,
    cancelRequested: false, error: null, result: null, progress: { version: 1, questions: [{ id: "costs", area: "money", critical: true,
      question: "What does a build cost?", status: "partial", searches: 1, findingIds: ["price"] }],
      findings: [{ id: "price", questionId: "costs", kind: "price", stance: "neutral", sourceRole: "primary", quote: "The server costs INR 9000.", url: "https://example.com/price", retrievedAt: "2026-11-03" }],
      stopReason: "time_limit", creditsReserved: 1, creditLimit: 100, elapsedMs: 1000, errors: [], asOf: "2026-11-03" } });
  it("keeps older and interrupted research readable through literal excerpts", () => {
    const run = savedRun(), cards = ideaMap(run.idea, run);
    expect(cards.find((c) => c.topic === "economics")).toMatchObject({ parentId: "approach", text: "The server costs INR 9000.", count: 1 });
    expect(cards.some((c) => c.kind === "blocker")).toBe(false);
  });
  it("attaches distinct insights to related idea cards and restores run-scoped resolutions", () => {
    const run = savedRun();
    run.mapInsights = [{ id: "insight_a", kind: "concern", title: "UPS cost unknown", explanation: "Check the UPS cost.",
      ideaKey: "approach", findingIds: ["price"], questionIds: ["costs"], nextCheck: "Get a component quote." }];
    const resolution = { runId: run.id, insightId: "insight_a", explanation: "I obtained a supplier quote.", addressedAt: "2026-11-03" };
    const state = WorkspaceState.parse({ id: "idea", title: "Servers", idea: run.idea, revision: 1, confirmedRevision: 1, messages: [], positions: {},
      createdAt: "2026-11-03", updatedAt: "2026-11-03", insightResolutions: { "run:insight_a": resolution } });
    const card = ideaMap(run.idea, run, state.insightResolutions).find((c) => c.kind === "concern");
    expect(card).toMatchObject({ parentId: "approach", addressed: resolution });
    const newer = { ...run, id: "new-run" };
    expect(ideaMap(newer.idea, newer, state.insightResolutions).find((c) => c.kind === "concern")?.addressed).toBeUndefined();
    expect(researchOutdated(2, run)).toBe(true);
  });
  it("does not display interpreted blockers while research is running", () => {
    const run = savedRun(); run.status = "running";
    run.mapInsights = [{ id: "draft", kind: "blocker", title: "Draft", explanation: "Not published yet", ideaKey: "description", findingIds: ["price"], questionIds: [], nextCheck: "Check" }];
    expect(ideaMap(run.idea, run).some((c) => c.kind === "blocker")).toBe(false);
  });
  it("places research and blockers near related ideas without overlapping cards", () => {
    const run = savedRun();
    const idea = WorkspaceIdea.parse({ description: "Servers", customer: "Developers", problem: "Hosting", approach: "UPS", location: "Cities", alternative: "Cloud" });
    run.mapInsights = [{ id: "block", kind: "blocker", title: "Cost", explanation: "Cost matters.", ideaKey: "approach", findingIds: ["price"], questionIds: [], nextCheck: "Check cost." }];
    const cards = ideaMap(idea, run), ideas = cards.filter((card) => card.kind === "idea"), research = cards.filter((card) => card.kind !== "idea");
    expect(ideas.find((card) => card.id === "description")).toMatchObject({ x: 0, y: 0 });
    expect(ideas.some((card) => card.x < 0)).toBe(true);
    expect(ideas.some((card) => card.x > 0)).toBe(true);
    for (const [index, card] of cards.entries()) for (const other of cards.slice(index + 1)) {
      expect(Math.abs(card.x - other.x) >= 278 || Math.abs(card.y - other.y) >= 240).toBe(true);
    }
    expect(research.find((card) => card.kind === "blocker")?.parentId).toBe("approach");
    for (const card of research) {
      const parent = cards.find((item) => item.id === card.parentId)!;
      expect(Math.hypot(card.x - parent.x, card.y - parent.y)).toBeLessThanOrEqual(900);
    }
  });
  it("keeps moved cards and avoids them when new cards appear", () => {
    const idea = WorkspaceIdea.parse({ description: "Servers", customer: "Developers", alternative: "Cloud" });
    const positions = { "clusters:customer": { x: 0, y: 560 }, "grouped:description": { x: 9000, y: 9000 } };
    const cards = ideaMap(idea, savedRun(), {}, idea, positions);
    expect(cards.find((card) => card.id === "customer")).toMatchObject({ x: 0, y: 560 });
    expect(cards.find((card) => card.id === "description")).toMatchObject({ x: 0, y: 0 });
    for (const [index, card] of cards.entries()) for (const other of cards.slice(index + 1)) {
      expect(Math.abs(card.x - other.x) >= 320 || Math.abs(card.y - other.y) >= 250).toBe(true);
    }
  });
  it("fits the clusters in the visible area on a narrow desktop and mobile", () => {
    const idea = WorkspaceIdea.parse({ description: "Servers", customer: "Developers", problem: "Hosting", approach: "UPS", location: "Cities", alternative: "Cloud" });
    const run = savedRun();
    run.mapInsights = Array.from({ length: 3 }, (_, index) => ({ id: `block-${index}`, kind: "blocker" as const,
      title: `Obstacle ${index}`, explanation: "Check this obstacle.", ideaKey: "approach" as const, findingIds: ["price"], questionIds: [], nextCheck: "Check." }));
    const cards = ideaMap(idea, run);
    for (const { width, height, inset } of [{ width: 1024, height: 680, inset: 624 }, { width: 390, height: 720, inset: 0 }]) {
      const camera = fitMapCamera(cards, { width, height }, inset);
      for (const card of cards) {
        expect(camera.x + (card.x - 142) * camera.zoom).toBeGreaterThanOrEqual(44);
        expect(camera.x + (card.x + 142) * camera.zoom).toBeLessThanOrEqual(width - inset - 44);
        expect(camera.y + (card.y - 120) * camera.zoom).toBeGreaterThanOrEqual(59);
        expect(camera.y + (card.y + 120) * camera.zoom).toBeLessThanOrEqual(height - 59);
      }
    }
  });
  it("shows every saved finding in its topic and keeps unlinked sources visible", () => {
    const run = savedRun(), report = run.progress!;
    report.findings.push({ ...report.findings[0]!, id: "extra", questionId: "unmapped" });
    const groups = groupResearch(report);
    expect(groups.find((group) => group.id === "economics")?.findings.map((f) => f.id)).toEqual(["price"]);
    expect(groups.find((group) => group.id === "other")?.findings.map((f) => f.id)).toEqual(["extra"]);
    expect(groups.flatMap((group) => group.findings)).toHaveLength(report.findings.length);
    expect(ideaMap(run.idea, run).find((card) => card.topic === "funding")?.text).toContain("Unknown");
    run.topicSummaryState = { status: "ready", startedAt: "2026-11-03", summaries: [{ topic: "economics", text: "One server costs INR 9000.", findingIds: ["price"] }] };
    expect(ideaMap(run.idea, run).find((card) => card.topic === "economics")?.text).toBe("One server costs INR 9000.");
  });
});

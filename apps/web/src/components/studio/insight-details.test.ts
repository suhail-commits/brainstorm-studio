import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { MapInsight } from "@brainstorm/shared";
import { InsightDetails } from "./insight-details";

const insight: MapInsight = { id: "cost", kind: "blocker", title: "Cost exceeds price", explanation: "The board costs more than your selling price.",
  ideaKey: "approach", findingIds: [], questionIds: [], nextCheck: "Find a cheaper board." };
const props = { insight, canCheck: true, outdated: false, onDiscuss: () => {}, onCheck: async () => {}, onResolve: async () => true };
describe("blocker details", () => {
  it("keeps the addressed explanation and its unverified status visible with a reopen action", () => {
    const html = renderToStaticMarkup(createElement(InsightDetails, { ...props, resolution: {
      runId: "run", insightId: "cost", explanation: "Supplier quoted a cheaper board.", addressedAt: "2026-11-03" } }));
    expect(html).toContain("Addressed by you");
    expect(html).toContain("Supplier quoted a cheaper board.");
    expect(html).toContain("Research has not verified this solution.");
    expect(html).toContain("Reopen");
    expect(html).toContain("Find a cheaper board.");
  });
  it("labels a concern as unverified and offers a check of an updated idea", () => {
    const html = renderToStaticMarkup(createElement(InsightDetails, { ...props, outdated: true, insight: { ...insight, kind: "concern" } }));
    expect(html).toContain("Needs checking · unverified");
    expect(html).toContain("Research updated idea");
    expect(html).toContain("Mark addressed");
    expect(html).not.toContain("⚠ Blocker");
  });
});

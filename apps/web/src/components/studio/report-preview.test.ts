import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { WorkspaceRun, WorkspaceState } from "@brainstorm/shared";
import { ReportDocument } from "./report-preview";

describe("printable research document", () => {
  it("includes the researched version, every finding, source URL, open question and addressed obstacle", () => {
    const workspace = WorkspaceState.parse({ id: "workspace", title: "Home servers", idea: { description: "Updated idea" }, revision: 2,
      confirmedRevision: 1, messages: [], positions: {}, createdAt: "2026-11-03", updatedAt: "2026-11-03",
      insightResolutions: { "run:block": { runId: "run", insightId: "block", explanation: "Found a cheaper board.", addressedAt: "2026-11-03" } } });
    const run = WorkspaceRun.parse({ id: "run", workspaceId: "workspace", revision: 1, idea: { description: "Original server idea" },
      mode: "full", focus: "", parentId: null, status: "partial", stage: "Done", createdAt: "2026-11-03", startedAt: null, finishedAt: null,
      cancelRequested: false, error: null, result: null, mapInsights: [{ id: "block", kind: "blocker", title: "Board cost", explanation: "The board is expensive.",
        ideaKey: "description", findingIds: ["a"], questionIds: ["economics"], nextCheck: "Find a cheaper board." }],
      progress: { version: 1, stopReason: "time_limit", creditsReserved: 1, creditLimit: 100, elapsedMs: 10, errors: [], asOf: "2026-11-03",
        questions: [{ id: "economics", area: "money", critical: true, question: "What does it cost?", status: "partial", searches: 1, findingIds: ["a", "b"] }],
        findings: ["a", "b"].map((id) => ({ id, questionId: "economics", kind: "price", stance: "neutral", sourceRole: "primary",
          quote: `Source ${id} says the price is INR 9000.`, url: `https://example.com/${id}`, retrievedAt: "2026-11-03" })) } });
    const html = renderToStaticMarkup(createElement(ReportDocument, { workspace, run }));
    for (const expected of ["Original server idea", "earlier version", "finished with gaps", "Source a says", "Source b says", "https://example.com/a", "https://example.com/b", "What does it cost?", "Found a cheaper board.", "Research has not verified this solution.", "No conclusion yet", "Unknown"]) expect(html).toContain(expected);
    expect(html).not.toContain("Updated idea");
  });
});

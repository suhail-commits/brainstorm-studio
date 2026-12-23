import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Dossier } from "@brainstorm/shared";
import { assessResearch, FakeModel } from "@brainstorm/engine";
import { WorkspaceFindings } from "./workspace-findings";

describe("a useful report with an unresolved verdict", () => {
  it("shows sourced facts before secondary sections, with unknown demand instead of a zero-percent claim", async () => {
    const now = new Date("2026-11-03");
    const dossier = Dossier.parse({ id: "dossier", marketId: "servers", marketShape: "hardware", gatheredAt: now,
      competitors: [{ id: "acme", name: "Acme" }], evidence: [], complaintClusters: [], adapterStatuses: { search: "ok" },
      research: { version: 1, stopReason: "no_progress", creditsReserved: 4, creditLimit: 100, elapsedMs: 5000, asOf: now, errors: [],
        questions: [{ id: "economics", area: "money", critical: true, question: "What prices and operating costs are disclosed?", status: "partial", searches: 1, findingIds: ["price"] }],
        findings: [{ id: "price", questionId: "economics", kind: "price", stance: "neutral", sourceRole: "primary",
          quote: "Acme lists its server at INR 9000, excluding shipping.", url: "https://acme.example/pricing", retrievedAt: now }],
      },
    });
    const validation = await assessResearch("result", "Home servers", { problem: "Home servers", payer: "developers", currentAlternative: "mini PCs", costOfInaction: "unknown", keywords: ["home servers"] }, dossier, new FakeModel({}, "[]"), now);
    const html = renderToStaticMarkup(createElement(WorkspaceFindings, { payload: { sample: false, validation, dossier }, match: undefined, onReset: () => {} }));
    expect(validation.verdict).toBe("GO_FIND_OUT");
    expect(html).toContain("Acme lists its server at INR 9000, excluding shipping.");
    expect(html.indexOf('aria-label="Research findings and gaps"')).toBeLessThan(html.indexOf('id="competition"'));
    expect(html).toContain("Unknown");
    expect(html).not.toContain("0%");
    expect(html).not.toContain('id="voice"');
    expect(html).not.toContain(">Why</p>");
    expect(html.match(/Research findings and gaps/g)).toHaveLength(1);
  });
});

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ResearchReport } from "@brainstorm/shared";
import { ResearchSummary, researchSourceLabel } from "./research-summary";

describe("saved research with gaps", () => {
  it("clearly distinguishes original information from reported information", () => {
    expect(researchSourceLabel({ sourceRole: "primary", url: "https://acme.example/pricing" })).toBe("Original source · acme.example");
    expect(researchSourceLabel({ sourceRole: "secondary", url: "https://news.example/acme" })).toBe("Reported by news.example");
    expect(researchSourceLabel({ sourceRole: "customer", url: "https://forum.example/review" })).toBe("Firsthand account · forum.example");
  });
  it.each(["credit_limit", "monthly_limit"] as const)("explains %s without exposing the provider's internal allowance", (stopReason) => {
    const report = ResearchReport.parse({ version: 1, stopReason, creditsReserved: 20, creditLimit: 20,
      elapsedMs: 1000, errors: [], findings: [], asOf: new Date("2026-11-02"), questions: [{
        id: "alternatives", area: "competition", critical: true, question: "Which alternatives serve this customer?",
        status: "unknown", searches: 1, findingIds: [],
      }] });
    const html = renderToStaticMarkup(createElement(ResearchSummary, { report }));
    expect(html).not.toMatch(/free usage|free monthly|Tavily|credits|allowance/i);
    expect(html).toContain("Still open:");
    expect(html).toContain("Which alternatives serve this customer?");
    expect(html).not.toContain("Checks completed.");
  });
});

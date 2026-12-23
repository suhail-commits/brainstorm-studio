import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ResearchReport } from "@brainstorm/shared";
import { ResearchTopicDetails } from "./research-topic-details";

describe("research topic details", () => {
  it("labels country context and unknown dates and exposes coverage gaps and related sources", () => {
    const report = ResearchReport.parse({ version: 1, stopReason: "no_progress", creditsReserved: 1, creditLimit: 20, elapsedMs: 10, errors: [], asOf: "2026-11-05",
      questions: [{ id: "market", area: "market", critical: false, question: "What is the market size?", status: "partial", searches: 1, findingIds: ["a"],
        coverage: [{ id: "market_size", question: "Product-market size?", status: "partial", searches: 1, findingIds: ["a"], gap: "Country context is insufficient." }] }],
      findings: [{ id: "a", questionId: "market", kind: "market_context", sourceRole: "primary", stance: "neutral", quote: "Population: 1000 people in India in 2023.", url: "https://api.worldbank.org/data", retrievedAt: "2026-11-05",
        collectionMethod: "world_bank", geography: "India", measurementDate: "2023", supportingSources: [{ url: "https://example.com/reported", quote: "The reported population was 1000.", sourceRole: "secondary" }] }] });
    const html = renderToStaticMarkup(createElement(ResearchTopicDetails, { summary: "Country context.", isExcerpt: false, findings: report.findings, questions: report.questions, onDiscussFinding: () => {}, onDiscussTopic: () => {} }));
    for (const text of ["not product-market size", "Published: Unknown", "Measurement period: 2023", "Country context is insufficient.", "https://example.com/reported", "same claim", "Partial evidence"]) expect(html).toContain(text);
  });
  it("shows the entire saved findings, sources and open questions", () => {
    const report = ResearchReport.parse({ version: 1, stopReason: "no_progress", creditsReserved: 1, creditLimit: 20, elapsedMs: 10, errors: [], asOf: "2026-11-04",
      questions: [{ id: "funding", area: "money", critical: false, question: "Is there a recent valuation?", status: "partial", searches: 1, findingIds: ["a", "b"] }],
      findings: ["a", "b"].map((id) => ({ id, questionId: "funding", kind: "funding_round", stance: "neutral", sourceRole: "secondary", company: "Example",
        quote: `The full source excerpt for finding ${id} contains the investment details.`, url: `https://example.com/${id}`, reportedDate: "2025", amount: "$5m", investors: ["Investor"], retrievedAt: "2026-11-04" })) });
    const html = renderToStaticMarkup(createElement(ResearchTopicDetails, { summary: "Two investment reports.", isExcerpt: false,
      findings: report.findings, questions: report.questions, onDiscussFinding: () => {}, onDiscussTopic: () => {} }));
    for (const expected of ["Two investment reports.", "finding a contains", "finding b contains", "https://example.com/a", "https://example.com/b", "Is there a recent valuation?", "$5m", "Investor", "2025", "Read full source"]) expect(html).toContain(expected);
  });
});

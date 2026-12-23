import { describe, expect, it } from "vitest";
import { Dossier, type ResearchReport } from "@brainstorm/shared";
import { mergeResearch } from "./workspace-research.js";

const report = (): ResearchReport => ({ version: 1, questions: [{ id: "funding", area: "money", question: "What was announced?", critical: false,
  status: "answered", searches: 1, findingIds: ["research_1"] }], findings: [{ id: "research_1", questionId: "funding", kind: "funding_round", stance: "neutral",
  sourceRole: "primary", quote: "Acme announced a round of USD 5 million.", url: "https://acme.example/news", retrievedAt: new Date("2026-10-01") }],
  stopReason: "complete", creditsReserved: 2, creditLimit: 5, elapsedMs: 30, errors: [], asOf: new Date("2026-10-01") });
describe("follow-up report versions", () => {
  it("remaps saved check citations and keeps valuation open after a funding-only follow-up", () => {
    const fresh = report(); fresh.questions[0]!.status = "partial";
    fresh.questions[0]!.coverage = [
      { id: "funding", question: "Funding rounds?", status: "answered", searches: 1, findingIds: ["research_1"] },
      { id: "valuation", question: "Valuation?", status: "unknown", searches: 1, findingIds: [], gap: "No dated valuation found." },
    ];
    const previous = Dossier.parse({ id: "before", marketId: "market", marketShape: "unknown", competitors: [], complaintClusters: [], evidence: [],
      gatheredAt: "2026-10-01", adapterStatuses: {}, research: report() });
    const result = { report: fresh, extracted: { evidence: [], competitors: [], marketShape: "unknown" as const, paraphrased: 0, degraded: null }, failed: false };
    const merged = mergeResearch("abcd1234-test", "market", result);
    expect(merged.research?.questions[0]?.coverage?.[0]?.findingIds).toEqual([merged.research?.findings[0]?.id]);
    expect(merged.research?.questions[0]?.coverage?.[0]?.findingIds).not.toEqual(["research_1"]);
    expect(mergeResearch("abcd1234-test", "market", result, previous).research?.questions[0]?.status).toBe("partial");
  });
  it("keeps original evidence and dates, deduplicates findings, and preserves old critical gaps", () => {
    const previous = Dossier.parse({ id: "before", marketId: "market", marketShape: "unknown", competitors: [], complaintClusters: [], evidence: [],
      gatheredAt: "2026-10-01", adapterStatuses: { search: "ok" }, research: report() });
    previous.research!.questions.push({ id: "demand", area: "customers", question: "Is there evidence of demand?", critical: true, status: "unknown", searches: 1, findingIds: [] });
    const fresh = report(); fresh.asOf = new Date("2026-11-02");
    const merged = mergeResearch("abcd1234-foo", "market", { report: fresh, extracted: { evidence: [], competitors: [], marketShape: "unknown", paraphrased: 0, degraded: null }, failed: false }, previous);
    expect(merged.research?.findings).toHaveLength(1);
    expect(merged.research?.findings[0]?.retrievedAt).toEqual(new Date("2026-10-01"));
    expect(merged.research?.questions.find((q) => q.id === "demand")?.status).toBe("unknown");
    expect(merged.research?.questions.find((q) => q.id === "funding")?.findingIds).toEqual(["research_1"]);
    expect(previous.research?.questions).toHaveLength(2);
  });
});

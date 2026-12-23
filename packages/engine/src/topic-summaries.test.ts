import { describe, expect, it } from "vitest";
import { WorkspaceIdea, type ResearchReport } from "@brainstorm/shared";
import { FakeModel } from "./model.js";
import { summarizeTopics } from "./topic-summaries.js";

const idea = WorkspaceIdea.parse({ description: "Home servers" });
const report: ResearchReport = { version: 1, stopReason: "no_progress", creditsReserved: 1, creditLimit: 100, elapsedMs: 100,
  errors: [], asOf: new Date("2026-11-03"), questions: [
    { id: "1234abcd_economics", area: "money", critical: true, question: "What do they cost?", status: "partial", searches: 1, findingIds: ["price"] },
    { id: "customer_need", area: "customers", critical: true, question: "What do customers need?", status: "partial", searches: 1, findingIds: ["account"] },
  ], findings: [
    { id: "price", questionId: "1234abcd_economics", kind: "price", stance: "neutral", sourceRole: "primary", quote: "The server is listed for INR 9000.", url: "https://example.com/prices", retrievedAt: new Date("2026-11-03") },
    { id: "account", questionId: "customer_need", kind: "customer_account", stance: "neutral", sourceRole: "customer", quote: "I host my own test applications.", url: "https://example.org/account", retrievedAt: new Date("2026-11-03") },
  ] };
const row = { topic: "economics", text: "One server is listed at INR 9000.", findingIds: ["price"] };
describe("topic summaries", () => {
  it("reviews exact quotes and keeps only independently accepted summaries", async () => {
    const reader = new FakeModel({}, JSON.stringify({ summaries: [row, { topic: "customer_need", text: "One customer hosts test apps.", findingIds: ["account"] }] }));
    const verifier = new FakeModel({}, '{"accepted":[0]}');
    expect(await summarizeTopics(idea, report, reader, verifier)).toEqual([row]);
    expect(verifier.calls[0]!.prompt).toContain(report.findings[0]!.quote);
    expect(verifier.calls[0]!.prompt).toContain(report.findings[1]!.quote);
  });
  it("rejects unknown IDs and citations from another topic before verification", async () => {
    const verifier = new FakeModel({}, '{"accepted":[0]}');
    await expect(summarizeTopics(idea, report, new FakeModel({}, JSON.stringify({ summaries: [{ ...row, findingIds: ["missing"] }, { ...row, findingIds: ["account"] }] })), verifier)).rejects.toThrow();
    expect(verifier.calls).toHaveLength(0);
  });
  it("fails conservatively if the verifier rejects or returns invalid indexes", async () => {
    for (const review of ['{"accepted":[]}', '{"accepted":[9]}', 'not json']) {
      await expect(summarizeTopics(idea, report, new FakeModel({}, JSON.stringify({ summaries: [row] })), new FakeModel({}, review))).rejects.toThrow();
    }
  });
  it("does not call either model when no findings were saved", async () => {
    const reader = new FakeModel(), verifier = new FakeModel();
    expect(await summarizeTopics(idea, { ...report, findings: [] }, reader, verifier)).toEqual([]);
    expect(reader.calls).toHaveLength(0); expect(verifier.calls).toHaveLength(0);
  });
});

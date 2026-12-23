import { describe, expect, it } from "vitest";
import { WorkspaceIdea, type ResearchReport } from "@brainstorm/shared";
import { buildMapInsights } from "./map-insights.js";
import { BrokenModel, FakeModel } from "./model.js";

const idea = WorkspaceIdea.parse({ description: "Home servers for INR 7000–10000", approach: "8 GB RAM and built-in UPS" });
const report: ResearchReport = { version: 1, stopReason: "no_progress", creditsReserved: 4, creditLimit: 100, elapsedMs: 1000,
  errors: [], asOf: new Date("2026-11-03"), questions: [{ id: "economics", area: "money", critical: true,
    question: "What are the component costs?", status: "partial", searches: 1, findingIds: ["cost"] }],
  findings: [{ id: "cost", questionId: "economics", kind: "cost", stance: "neutral", sourceRole: "primary",
    quote: "The proposed motherboard costs INR 12000, including tax.", url: "https://supplier.example/board", retrievedAt: new Date("2026-11-03") }],
};
const candidate = { kind: "blocker", title: "The board exceeds your price", explanation: "This board alone costs more than your INR 10000 selling price.",
  ideaKey: "approach", findingIds: ["cost"], questionIds: ["economics"], nextCheck: "Find a cheaper board and price the complete build." };
const reader = (insights: unknown[]) => new FakeModel({}, JSON.stringify({ insights }));

describe("grounded map insights", () => {
  it("requires independent approval and passes exact source context to the verifier", async () => {
    const verifier = new FakeModel({}, '{"accepted":[0]}');
    const result = await buildMapInsights(idea, report, reader([candidate]), verifier);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject(candidate);
    expect(verifier.calls[0]!.prompt).toContain(report.findings[0]!.quote);
    expect(verifier.calls[0]!.prompt).toContain(idea.description);
    expect(result[0]!.id).toMatch(/^insight_[a-f0-9]{16}$/);
  });
  it("drops invented citations before spending a verification call", async () => {
    const verifier = new FakeModel({}, '{"accepted":[0]}');
    expect(await buildMapInsights(idea, report, reader([{ ...candidate, findingIds: ["invented"] }]), verifier)).toEqual([]);
    expect(verifier.calls).toHaveLength(0);
  });
  it("does not turn a semantic rejection into an unverified fallback blocker", async () => {
    expect(await buildMapInsights(idea, report, reader([candidate]), new FakeModel({}, '{"accepted":[]}'))).toEqual([]);
  });
  it("returns no interpreted claims when either model is unavailable", async () => {
    expect(await buildMapInsights(idea, report, new BrokenModel(), new FakeModel())).toEqual([]);
    expect(await buildMapInsights(idea, report, reader([candidate]), new BrokenModel())).toEqual([]);
  });
  it("keeps a specific unresolved assumption distinct from a blocker", async () => {
    const concern = { ...candidate, kind: "concern", title: "UPS costs need checking", explanation: "The complete build cost is still unknown." };
    const result = await buildMapInsights(idea, report, reader([concern]), new FakeModel({}, '{"accepted":[0]}'));
    expect(result[0]?.kind).toBe("concern");
    const failed = { ...report, questions: report.questions.map((q) => ({ ...q, status: "retrieval_failed" as const })) };
    expect(await buildMapInsights(idea, failed, reader([concern]), new FakeModel({}, '{"accepted":[0]}'))).toEqual([]);
  });
  it("rejects uncited blockers, unknown source roles and absent idea targets", async () => {
    for (const item of [{ ...candidate, findingIds: [] }, { ...candidate, ideaKey: "customer" }]) {
      expect(await buildMapInsights(idea, report, reader([item]), new FakeModel({}, '{"accepted":[0]}'))).toEqual([]);
    }
    const unclear = { ...report, findings: report.findings.map((f) => ({ ...f, sourceRole: "unknown" as const })) };
    expect(await buildMapInsights(idea, unclear, reader([candidate]), new FakeModel({}, '{"accepted":[0]}'))).toEqual([]);
  });
  it("does not start interpretation without checked research", async () => {
    const model = new FakeModel();
    expect(await buildMapInsights(idea, { ...report, findings: [] }, model, model)).toEqual([]);
    expect(model.calls).toHaveLength(0);
  });
  it("caps takeaways, deduplicates claims and uses stable IDs for the same saved input", async () => {
    const items = Array.from({ length: 5 }, (_, i) => ({ ...candidate, kind: "finding", title: `Takeaway ${i}` }));
    const verify = () => new FakeModel({}, '{"accepted":[0,1,2,3,4,5,6]}');
    const input = [...items, candidate, candidate];
    const first = await buildMapInsights(idea, report, reader(input), verify());
    const second = await buildMapInsights(idea, report, reader(input), verify());
    expect(first.filter((i) => i.kind === "finding")).toHaveLength(4);
    expect(first.filter((i) => i.kind === "blocker")).toHaveLength(1);
    expect(first).toEqual(second);
  });
  it("rejects malformed verification instead of trusting a generated claim", async () => {
    expect(await buildMapInsights(idea, report, reader([candidate]), new FakeModel({}, '{"accepted":[99]}'))).toEqual([]);
  });
});

import { describe, expect, it } from "vitest";
import { WorkspaceIdea } from "@brainstorm/shared";
import { FakeModel } from "./model.js";
import { presentIdea } from "./idea-presentation.js";

const idea = WorkspaceIdea.parse({ description: "i want to sell small home servers", customer: "like developers and samll businesses",
  approach: "8gb ram and built in ups for 7 to 10k inr", location: "mostly in cities, but outside cities is fine" });
const revised = { ...idea, description: "A business selling small home servers.", customer: "Developers and small businesses.",
  approach: "Small servers with 8 GB of RAM and a built-in UPS, priced at ₹7,000–₹10,000.",
  location: "Primarily cities, with sales outside cities too." };
const writer = (summaries: object = revised) => new FakeModel({}, JSON.stringify({ summaries }));

describe("idea card presentation", () => {
  it("rewrites old informal text after independent verification without changing the original idea", async () => {
    const verifier = new FakeModel({}, '{"accepted":["description","customer","approach","location"]}');
    const output = await presentIdea(idea, writer(), verifier);
    expect(output.complete).toBe(true); expect(output.summaries).toEqual(revised);
    expect(idea.customer).toBe("like developers and samll businesses");
    expect(verifier.calls[0]!.prompt).toContain(idea.approach);
  });
  it("keeps original text for rejected claims and never fills an empty card", async () => {
    const invented = { ...revised, problem: "Demand for servers is growing", customer: "Developers who need low latency" };
    const result = await presentIdea(idea, writer(invented), new FakeModel({}, '{"accepted":["description","approach","location"]}'));
    expect(result.complete).toBe(false); expect(result.summaries.customer).toBe(idea.customer);
    expect(result.summaries.problem).toBe("");
  });
  it("does not accept an unchanged informal chat message as a revision", async () => {
    const only = WorkspaceIdea.parse({ customer: "like developers and samll businesses" });
    const verifier = new FakeModel({}, '{"accepted":["customer"]}');
    await expect(presentIdea(only, writer(only), verifier)).rejects.toThrow();
    expect(verifier.calls).toHaveLength(0);
  });
  it("rejects invalid verification and never displays an unreviewed rewrite", async () => {
    await expect(presentIdea(idea, writer(), new FakeModel({}, '{"accepted":["problem"]}'))).rejects.toThrow();
    await expect(presentIdea(idea, writer(), new FakeModel({}, '{"accepted":[]}'))).rejects.toThrow();
  });
});

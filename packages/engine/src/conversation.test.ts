import { describe, expect, it } from "vitest";
import { WorkspaceState, WorkspaceRun, interviewProgress } from "@brainstorm/shared";
import { converse, explicitlyRequestsResearch } from "./conversation.js";
import { FakeModel } from "./model.js";

const state = () => WorkspaceState.parse({ id: "test", title: "Idea", idea: { description: "A toy business" }, revision: 1,
  confirmedRevision: null, messages: [], positions: {}, createdAt: "2026-11-02", updatedAt: "2026-11-02" });
const question = { kind: "question", text: "Which customer would you like to focus on first?" };
const model = (reply: object = {}) => new FakeModel({}, JSON.stringify({ paragraphs: [question], ...reply }));
const patch = (key: string, summary: string, quote: string, messageId = "latest-user") => ({ key, summary, support: [{ messageId, quote }] });
const user = (id: string, text: string) => ({ id, text, role: "user" as const, kind: "conversation" as const, citations: [], createdAt: "2026-11-02" });
const run = () => WorkspaceRun.parse({ id: "run", workspaceId: "test", revision: 1, idea: {}, mode: "full", focus: "", parentId: null,
  status: "complete", stage: "Done", createdAt: "2026-11-02", startedAt: null, finishedAt: null, cancelRequested: false, error: null, result: null,
  progress: { version: 1, questions: [], findings: [{ id: "research_1", questionId: "funding", kind: "funding_round", stance: "neutral", sourceRole: "primary",
    quote: "Acme announced a funding round of USD 5 million.", url: "https://acme.example/news", retrievedAt: new Date() }],
    stopReason: "complete", creditsReserved: 2, creditLimit: 20, elapsedMs: 10, errors: [], asOf: new Date() } });

describe("workspace conversation", () => {
  it("rewrites supplied meaning into concise cards and rejects fabricated support", async () => {
    const reply = await converse(state(), [], "like developers and samll business who can have some infra to their own", model({ patches: [
      patch("customer", "Developers and small businesses seeking their own infrastructure", "developers and samll business who can have some infra to their own"),
      patch("approach", "AI-managed hardware", "AI-powered servers"), patch("__proto__", "bad", "developers"),
    ] }));
    expect(reply.idea.customer).toBe("Developers and small businesses seeking their own infrastructure"); expect(reply.idea.approach).toBe("");
  });
  it("does not copy the first raw chat message into a card as a fallback", async () => {
    const current = state(); current.idea.description = "";
    expect((await converse(current, [], "i have an idea fo home serers", model())).idea.description).toBe("");
  });
  it("retains earlier uses while applying an explicit city-location correction", async () => {
    const current = state(); current.idea.location = "Outside cities";
    current.messages = [user("use", "developers can host their sandbox and apps"), user("old-location", "outside cities")];
    const text = "no I mean mainly in cities but selling outside cities is fine too";
    const reply = await converse(current, [], text, model({ patches: [
      patch("location", "Primarily city-based customers; sales outside cities are also possible", "mainly in cities but selling outside cities is fine too"),
      patch("problem", "Hosting development sandboxes and applications", "developers can host their sandbox and apps", "use"),
    ] }));
    expect(reply.idea.location).toContain("Primarily city-based"); expect(reply.idea.problem).toContain("sandboxes");
  });
  it("does not overwrite an existing card using only stale user evidence", async () => {
    const current = state(); current.idea.location = "Mostly cities"; current.messages = [user("old", "outside cities")];
    const reply = await converse(current, [], "8GB RAM", model({ patches: [patch("location", "Outside cities", "outside cities", "old")] }));
    expect(reply.idea.location).toBe("Mostly cities");
  });
  it("clarifies conflicting geography before allowing either interpretation onto the map", async () => {
    const current = state(); const fake = model({ patches: [patch("location", "Outside cities", "anywhere but in cities")], readyForReview: true });
    const reply = await converse(current, [], "anywhere but in cities", fake);
    expect(reply.idea.location).toBe(""); expect(reply.interview.stage).toBe("collecting");
    expect(reply.paragraphs[0]?.text).toContain("mainly in cities"); expect(fake.calls).toHaveLength(0);
  });
  it("leaves an unknown topic open and moves to a different question", async () => {
    const current = state(); current.interview.lastTopic = "approach";
    const reply = await converse(current, [], "i dont have an answer", model({
      patches: [patch("approach", "No answer yet", "i dont have an answer")],
      questionTopic: "alternative", paragraphs: [{ kind: "question", text: "Would this replace an existing device or a rented server?" }],
    }));
    expect(reply.idea.approach).toBe(""); expect(reply.interview.unknowns).toContain("approach"); expect(reply.interview.lastTopic).toBe("alternative");
  });
  it("can record a real detail alongside uncertainty without inventing currency", async () => {
    const reply = await converse(state(), [], "idk but I want a price of 7 to 10k", model({
      patches: [patch("approach", "Target price: 7–10k; currency not decided", "price of 7 to 10k")],
    }));
    expect(reply.idea.approach).toContain("currency not decided");
  });
  it("does not treat a bare yes as proof of customer preference", async () => {
    const reply = await converse(state(), [], "yes", model({ patches: [patch("problem", "Customers prefer a built-in UPS", "yes")] }));
    expect(reply.idea.problem).toBe("");
  });
  it("retains early answers in the entire bounded interview context", async () => {
    const current = state(); current.messages = Array.from({ length: 14 }, (_, i) => [user(`u${i}`, `detail ${i}`),
      { ...user(`a${i}`, `specific follow-up ${i}?`), role: "assistant" as const }]).flat();
    const fake = model(); await converse(current, [], "last detail", fake);
    const context = JSON.parse(fake.calls[0]!.prompt);
    expect(context.history[0].text).toBe("detail 0"); expect(context.forceReview).toBe(true); expect(context.turns).toBe(15);
  });
  it("produces the final recap at 15 replies even if the model wants more questions", async () => {
    const current = state(); current.messages = Array.from({ length: 14 }, (_, i) => user(`u${i}`, `detail ${i}`));
    const reply = await converse(current, [], "final answer", model());
    expect(reply.interview.stage).toBe("review");
    expect(reply.paragraphs).toEqual([{ kind: "conversation", text: "Review the idea summary below. You can edit it before starting research.", citations: [] }]);
  });
  it("hands off early when essentials are understood; acknowledged unknowns are allowed", async () => {
    const current = state(); current.idea.customer = "Developers"; current.interview.unknowns = ["problem", "approach", "alternative"];
    const reply = await converse(current, [], "I have not settled the price", model({ readyForReview: true }));
    expect(reply.interview.stage).toBe("review"); expect(reply.paragraphs[0]?.text).not.toContain("?");
  });
  it("does not finish the meeting-assistant interview after only learning the audience and web-app format", async () => {
    const current = state(); current.idea = WorkspaceState.parse({ ...current, idea: { description: "A real-time meeting assistant",
      customer: "Freelancers and startup founders", problem: "Meeting notes and BRDs", approach: "A web app" } }).idea;
    const reply = await converse(current, [], "web app", model({ readyForReview: true,
      paragraphs: [{ kind: "question", text: "What do you use for meeting notes today, and what would you like to change?" }], questionTopic: "alternative" }));
    expect(reply.interview.stage).toBe("collecting"); expect(reply.paragraphs[0]?.text).toContain("meeting notes today");
  });
  it("allows users to continue refining after an early review offer", async () => {
    const current = state(); current.interview.stage = "review";
    const fake = model(); const reply = await converse(current, [], "I want to refine the first customer", fake);
    expect(JSON.parse(fake.calls[0]!.prompt).forceReview).toBe(false);
    expect(reply.interview.stage).toBe("collecting"); expect(reply.paragraphs[0]?.text).toContain("?");
  });
  it("does not hand off prematurely when basic customer/use context is missing", async () => {
    expect((await converse(state(), [], "A home server", model({ readyForReview: true, unknowns: ["customer", "problem"] }))).interview.stage).toBe("collecting");
  });
  it("rejects a repeated question rather than falling back to a stock questionnaire", async () => {
    const current = state(); current.interview.askedQuestions = [question.text];
    await expect(converse(current, [], "developers", model())).rejects.toThrow("usable, new reply");
  });
  it("allows one question per response", async () => {
    const reply = await converse(state(), [], "developers", model({ paragraphs: [question, { kind: "question", text: "What hardware will you use?" }] }));
    expect(reply.paragraphs).toHaveLength(1);
  });
  it("drops unsupported factual sentences and unknown citations", async () => {
    const reply = await converse(state(), [run()], "Explain the funding", model({ paragraphs: [
      { kind: "fact", text: "The market is worth billions. Acme announced USD 5 million [src_1]. Rivals raised more [src_999]." },
    ] }));
    expect(reply.paragraphs).toHaveLength(1); expect(reply.paragraphs[0]?.text).toBe("Acme announced USD 5 million .");
    expect(reply.paragraphs[0]?.citations[0]?.url).toBe("https://acme.example/news");
  });
  it("requires review before the initial search even for an explicit request", async () => {
    const reply = await converse(state(), [], "Can you find more competitors in India?", model({ intent: "research", researchQuestion: "Find toy competitors in India" }));
    expect(reply.researchQuestion).toBeNull(); expect(reply.interview.stage).toBe("review");
  });
  it("accepts explicit follow-up research without restarting the interview", async () => {
    const current = state(); current.interview.stage = "review";
    const reply = await converse(current, [run()], "Can you find more competitors in India?", model({ intent: "research", researchQuestion: "Find toy competitors in India" }));
    expect(reply.researchQuestion).toBe("Find toy competitors in India"); expect(reply.paragraphs[0]?.text).toContain("?");
  });
  it("does not start a search while explaining existing research", async () => {
    const reply = await converse(state(), [run()], "Explain the research", model({ intent: "research", researchQuestion: "funding" }));
    expect(reply.researchQuestion).toBeNull();
  });
  it("does not give the model findings for an earlier idea revision", async () => {
    const current = state(); current.revision = 2;
    const fake = model(); await converse(current, [run()], "What about demand?", fake);
    expect(JSON.parse(fake.calls[0]!.prompt).sources).toEqual([]);
  });
  it("reads old saved workspaces with defaults and an inferred reply limit", () => {
    const current = state(); current.messages = Array.from({ length: 16 }, (_, i) => user(`u${i}`, `detail ${i}`));
    expect(current.idea.alternative).toBe(""); expect(interviewProgress(current).reviewing).toBe(true);
    expect(interviewProgress(current, true).reviewing).toBe(false);
  });
  it.each(["What if we target students?", "What did you find?", "I don't want you to research this", "Explain the research"])("keeps discussion out of web search: %s", (text) => {
    expect(explicitlyRequestsResearch(text)).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import { DOG_DOSSIER, DOG_VALIDATION } from "../../fixtures/sample";
import { DEMO_STAGE_POSES, workspaceDemoFindings, workspaceDemoFrame } from "./workspace-demo-story";
import { scrollStoryFrame } from "./scroll-story";

describe("workspace demo timeline", () => {
  it("holds a stage for small scroll changes and settles on readable evidence before exploration", () => {
    for (const scroll of [.55, .56, .58, .59]) {
      const frame = workspaceDemoFrame(scrollStoryFrame(scroll, DEMO_STAGE_POSES).progress);
      expect(Object.values(frame.nodes).every((amount) => amount === 1)).toBe(true);
      expect(frame.detail).toBe(0);
    }
    for (const scroll of [.75, .76, .78, .79]) {
      const frame = workspaceDemoFrame(scrollStoryFrame(scroll, DEMO_STAGE_POSES).progress);
      expect(frame.detail).toBe(1);
      expect(frame.interactive).toBe(false);
    }
    expect(workspaceDemoFrame(DEMO_STAGE_POSES[1]).nodes.customer).toBe(1);
    expect(workspaceDemoFrame(DEMO_STAGE_POSES[2]).nodes.trust).toBe(1);
    expect(workspaceDemoFrame(DEMO_STAGE_POSES[3]).detail).toBe(1);
    expect(workspaceDemoFrame(DEMO_STAGE_POSES[4]).interactive).toBe(true);
  });
  it("shows chat, then ideas, then research and evidence before enabling cards", () => {
    const initial = workspaceDemoFrame(0);
    expect(initial.messages).toEqual([0, 0, 0, 0]);
    expect(Object.values(initial.nodes)).toEqual([0, 0, 0, 0, 0]);
    expect(initial.interactive).toBe(false);
    const ideas = workspaceDemoFrame(.42);
    expect(ideas.nodes.idea).toBe(1); expect(ideas.nodes.customer).toBe(1);
    expect(ideas.nodes.competition).toBe(0);
    expect(workspaceDemoFrame(.74).nodes.trust).toBe(1);
    expect(workspaceDemoFrame(.84).detail).toBe(1);
    expect(workspaceDemoFrame(.84).interactive).toBe(false);
    const end = workspaceDemoFrame(1);
    expect(end.phase).toBe(4); expect(end.interactive).toBe(true);
    expect(end.detail).toBe(0); expect(end.cursor.opacity).toBe(0);
    expect(end.messages.every((amount) => amount === 1)).toBe(true);
    expect(Object.values(end.nodes).every((amount) => amount === 1)).toBe(true);
    expect(end.camera).toEqual({ x: -0, y: -0, scale: 1 });
  });
  it("retraces and jumps without leaving details or clickable hidden cards", () => {
    const points = [0, .12, .28, .43, .62, .75, .81, .87, .92, 1];
    const forward = points.map(workspaceDemoFrame);
    expect([...points].reverse().map(workspaceDemoFrame)).toEqual([...forward].reverse());
    expect(workspaceDemoFrame(.919).interactive).toBe(false);
    expect(workspaceDemoFrame(.92).interactive).toBe(true);
    expect(workspaceDemoFrame(-1)).toEqual(workspaceDemoFrame(0));
    expect(workspaceDemoFrame(2)).toEqual(workspaceDemoFrame(1));
    expect(workspaceDemoFrame(NaN)).toEqual(workspaceDemoFrame(0));
  });
  it("keeps every animated value bounded across the timeline", () => {
    for (let index = 0; index <= 100; index++) {
      const frame = workspaceDemoFrame(index / 100);
      for (const value of [...frame.messages, ...Object.values(frame.nodes), frame.detail, frame.cursor.opacity]) {
        expect(value).toBeGreaterThanOrEqual(0); expect(value).toBeLessThanOrEqual(1);
      }
      if (frame.interactive) expect(Object.values(frame.nodes).every((value) => value === 1)).toBe(true);
    }
  });
});

describe("illustrative workspace evidence", () => {
  it("uses fixture quotations, keeps their IDs, and never exposes fake source URLs", () => {
    const findings = workspaceDemoFindings(DOG_VALIDATION, DOG_DOSSIER);
    expect(findings.map((item) => item.id)).toEqual(["competition", "customers", "trust"]);
    for (const finding of findings) {
      expect(finding.evidence.length).toBeGreaterThan(0);
      for (const source of finding.evidence) {
        expect(DOG_DOSSIER.evidence.find((item) => item.id === source.id)?.quote).toBe(source.quote);
        expect(source).not.toHaveProperty("url");
      }
    }
    expect(JSON.stringify(findings)).not.toContain("https://");
  });
  it("omits claims whose evidence or matching scenario disappears", () => {
    expect(workspaceDemoFindings(DOG_VALIDATION, { ...DOG_DOSSIER, marketId: "other" })).toEqual([]);
    expect(workspaceDemoFindings(DOG_VALIDATION, { ...DOG_DOSSIER, evidence: [] })).toEqual([]);
    expect(workspaceDemoFindings({ ...DOG_VALIDATION, citedEvidenceIds: [] }, DOG_DOSSIER).map((item) => item.id)).toEqual(["competition"]);
  });
});

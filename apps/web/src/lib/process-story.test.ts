import { describe, expect, it } from "vitest";
import { processMotionRunning, processPointerResponse, processStoryFrame, PROCESS_STAGE_POSES, RESEARCH_PATHS } from "./process-story";
import { scrollStoryFrame } from "./scroll-story";

describe("kinetic process story", () => {
  it("holds the sentence, idea, research and findings in their own scroll bands", () => {
    const [sentence, idea, research, results] = [.2, .45, .7, .95].map((p) => processStoryFrame(scrollStoryFrame(p, PROCESS_STAGE_POSES).progress));
    expect(sentence!.sentence).toEqual([1, 1, 1, 1]);
    expect(idea!.core.opacity).toBe(1);
    expect(research!.routes.every((route) => route.opacity === 1 && route.draw === 1)).toBe(true);
    expect(results!.results.every((result) => result.opacity === 1)).toBe(true);
    for (const scroll of [.68, .7, .72, .74]) {
      const frame = processStoryFrame(scrollStoryFrame(scroll, PROCESS_STAGE_POSES).progress);
      expect(frame.routes.every((route) => route.opacity === 1)).toBe(true);
      expect(frame.results.every((result) => result.opacity === 0)).toBe(true);
    }
  });
  it("types the idea, assembles its letters, spreads research and resolves findings and challenges", () => {
    expect(processStoryFrame(0).sentence).toEqual([0, 0, 0, 0]);
    const sentence = processStoryFrame(.2);
    expect(sentence.sentence).toEqual([1, 1, 1, 1]);
    expect(sentence.core.opacity).toBe(0);
    const idea = processStoryFrame(.39);
    expect(idea.core).toEqual({ opacity: 1, scale: 1 });
    expect(idea.letters.every((letter) => Object.values(letter).every((value) => value === 0))).toBe(true);
    const research = processStoryFrame(.68);
    expect(research.captions).toEqual([0, 1, 0]);
    expect(research.routes.map(({ x, y }) => ({ x, y }))).toEqual(RESEARCH_PATHS.map(({ x, y }) => ({ x, y })));
    expect(research.routes.every((route) => route.draw === 1 && route.opacity === 1)).toBe(true);
    expect(research.core.scale).toBeCloseTo(.58);
    const findings = processStoryFrame(.96);
    expect(findings.captions).toEqual([0, 0, 1]); expect(findings.core.opacity).toBe(0);
    expect(findings.routes.every((route) => route.opacity === 0 && route.lineOpacity === 0)).toBe(true);
    expect(findings.results).toEqual([{ opacity: 1, y: 0 }, { opacity: 1, y: 0 }]);
  });
  it("reverses and handles skipped scroll positions without stale transforms", () => {
    const points = [0, .1, .14, .25, .38, .55, .62, .73, .84, .9, 1];
    const forward = points.map(processStoryFrame);
    expect([...points].reverse().map(processStoryFrame)).toEqual([...forward].reverse());
    expect(processStoryFrame(-1)).toEqual(processStoryFrame(0));
    expect(processStoryFrame(2)).toEqual(processStoryFrame(1));
    expect(processStoryFrame(NaN)).toEqual(processStoryFrame(0));
  });
  it("holds the assembled idea, complete research and final results between transformations", () => {
    for (const progress of [.38, .4, .42]) {
      const frame = processStoryFrame(progress);
      expect(frame.core).toEqual({ opacity: 1, scale: 1 });
      expect(frame.routes.every((route) => route.opacity === 0)).toBe(true);
    }
    for (const progress of [.63, .68, .73]) {
      const frame = processStoryFrame(progress);
      expect(frame.routes.every((route) => route.opacity === 1 && route.draw === 1)).toBe(true);
      expect(frame.results.every((result) => result.opacity === 0)).toBe(true);
    }
    expect(processStoryFrame(.94).results).toEqual(processStoryFrame(1).results);
  });
  it("keeps the whole composition bounded and captions readable throughout", () => {
    for (let index = 0; index <= 100; index++) {
      const frame = processStoryFrame(index / 100);
      expect(frame.captions.reduce((total, value) => total + value, 0)).toBeCloseTo(1);
      expect(frame.captions[frame.stage]).toBeGreaterThanOrEqual(.5 - Number.EPSILON);
      for (const value of [...frame.captions, ...frame.sentence, frame.core.opacity, frame.field, ...frame.routes.flatMap((route) => [route.draw, route.opacity, route.lineOpacity]), ...frame.results.map((result) => result.opacity)]) {
        expect(value).toBeGreaterThanOrEqual(0); expect(value).toBeLessThanOrEqual(1);
      }
      expect(frame.routes.every((route) => route.x >= 0 && route.x <= 1000 && route.y >= 0 && route.y <= 600)).toBe(true);
      expect(frame.routes.some((route) => route.path.includes("NaN"))).toBe(false);
      expect(frame.letters.every((letter) => Object.values(letter).every(Number.isFinite))).toBe(true);
    }
  });
});

describe("decorative interaction", () => {
  it("uses bounded nearby motion and resets outside its radius", () => {
    expect(processPointerResponse(151, 0)).toEqual({ x: 0, y: 0, strength: 0 });
    expect(processPointerResponse(NaN, 1)).toEqual({ x: 0, y: 0, strength: 0 });
    expect(processPointerResponse(1, 1, 0)).toEqual({ x: 0, y: 0, strength: 0 });
    for (let x = -200; x <= 200; x += 5) for (let y = -200; y <= 200; y += 5) {
      const response = processPointerResponse(x, y);
      expect(Math.hypot(response.x, response.y)).toBeLessThanOrEqual(6);
      expect(response.strength).toBeGreaterThanOrEqual(0); expect(response.strength).toBeLessThanOrEqual(1);
    }
  });
  it("pauses ambient movement offscreen, in hidden tabs and under reduced motion", () => {
    expect(processMotionRunning(true, false, false)).toBe(true);
    expect(processMotionRunning(false, false, false)).toBe(false);
    expect(processMotionRunning(true, true, false)).toBe(false);
    expect(processMotionRunning(true, false, true)).toBe(false);
  });
});

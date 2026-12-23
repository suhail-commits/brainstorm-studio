import { describe, expect, it } from "vitest";
import { scrollStoryFrame } from "./scroll-story";
import { PROCESS_STAGE_POSES } from "./process-story";
import { DEMO_STAGE_POSES } from "./workspace-demo-story";

describe.each([
  { name: "How it works", poses: PROCESS_STAGE_POSES, travel: 3.6 },
  { name: "Inside the workspace", poses: DEMO_STAGE_POSES, travel: 4.8 },
])("$name scroll pacing", ({ poses, travel }) => {
  it("gives every complete scene a long, motionless reading band", () => {
    for (let stage = 0; stage < poses.length; stage++) {
      const frames = [.72, .8, .9, .99].map((within) => scrollStoryFrame((stage + within) / poses.length, poses));
      expect(frames.every((frame) => frame.stage === stage && frame.progress === poses[stage])).toBe(true);
      // The longer transition still leaves a settled hold at laptop heights.
      expect(travel * 650 / poses.length * .3).toBeGreaterThan(170);
    }
  });
  it("keeps the transition moving across the scroll band rather than finishing in a short burst", () => {
    for (let stage = 0; stage < poses.length; stage++) {
      const from = stage === 0 ? 0 : poses[stage - 1]!;
      const samples = [.2, .4, .6].map((within) => scrollStoryFrame((stage + within) / poses.length, poses).progress);
      expect(samples[0]).toBeGreaterThan(from);
      expect(samples[1]).toBeGreaterThan(samples[0]!);
      expect(samples[2]).toBeGreaterThan(samples[1]!);
      expect(samples[2]).toBeLessThan(poses[stage]!);
      // No additional acceleration on top of the elements' own easing.
      expect(samples[1]! - samples[0]!).toBeCloseTo(samples[2]! - samples[1]!, 8);
    }
  });
  it("cannot cross multiple stages with a light 100px scroll at the shortest viewport", () => {
    const delta = 100 / (travel * 650);
    for (let tick = 0; tick <= 1000; tick++) {
      const before = scrollStoryFrame(tick / 1000, poses);
      const after = scrollStoryFrame(tick / 1000 + delta, poses);
      expect(after.stage - before.stage).toBeLessThanOrEqual(1);
    }
  });
  it("does not snap when crossing a stage boundary in either direction", () => {
    for (let stage = 1; stage < poses.length; stage++) {
      const boundary = stage / poses.length;
      expect(scrollStoryFrame(boundary, poses).progress).toBe(poses[stage - 1]);
      expect(scrollStoryFrame(boundary + .00001, poses).progress).toBeCloseTo(poses[stage - 1]!, 4);
      expect(scrollStoryFrame(boundary - .00001, poses).progress).toBe(poses[stage - 1]);
    }
  });
  it("has identical output on pause, reverse, refresh and re-entry, without time-driven catch-up", () => {
    const positions = [0, .04, .19, .3, .51, .68, .79, .92, 1];
    const forward = positions.map((p) => scrollStoryFrame(p, poses));
    expect([...positions].reverse().map((p) => scrollStoryFrame(p, poses))).toEqual([...forward].reverse());
    expect(positions.map((p) => scrollStoryFrame(p, poses))).toEqual(forward);
    expect(scrollStoryFrame(-1, poses).progress).toBe(0);
    expect(scrollStoryFrame(NaN, poses).progress).toBe(0);
    expect(scrollStoryFrame(2, poses).progress).toBe(1);
  });
});

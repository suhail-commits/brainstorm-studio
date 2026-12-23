import { describe, expect, it } from "vitest";
import { paperScrollFold } from "./paper-scroll";

const card = (left: number, top: number, width = 352, height = 288) => ({
  left, top, width, height, right: left + width, bottom: top + height,
});

describe("paper scroll reveal", () => {
  it("unfolds over a scroll distance and reverses along the same path", () => {
    const path = [900, 800, 700, 600, 500, 400];
    const folds = path.map((top) => paperScrollFold(card(200, top), 1440, 900));
    expect(folds[0]).toBe(0.9);
    expect(folds.at(-1)).toBe(0);
    expect(folds).toEqual([...folds].sort((a, b) => b - a));
    expect(folds.filter((fold) => fold > 0 && fold < 0.9).length).toBeGreaterThan(2);
    expect([...path].reverse().map((top) => paperScrollFold(card(200, top), 1440, 900)))
      .toEqual([...folds].reverse());
  });

  it("replays symmetrically when returning from above the section", () => {
    for (const visible of [0, 100, 200, 300, 450]) {
      const fromBelow = card(200, 900 - visible);
      const fromAbove = card(200, visible - 288);
      expect(paperScrollFold(fromAbove, 1440, 900)).toBe(paperScrollFold(fromBelow, 1440, 900));
    }
  });

  it("also unfolds and refolds as the desktop rail moves sideways", () => {
    const folds = [1440, 1340, 1240, 1140, 1000].map((left) => paperScrollFold(card(left, 300), 1440, 900));
    expect(folds[0]).toBe(0.9);
    expect(folds.at(-1)).toBe(0);
    expect(folds).toEqual([...folds].sort((a, b) => b - a));
    expect(paperScrollFold(card(-352, 300), 1440, 900)).toBe(0.9);
  });

  it("keeps cards flat and interactive at the pinned position on short screens", () => {
    expect(paperScrollFold(card(40, 224), 1024, 480)).toBe(0);
    expect(paperScrollFold(card(24, 280, 327, 208), 375, 800)).toBe(0);
    expect(paperScrollFold(card(200, 300), 1440, 900)).toBe(0);
  });
});

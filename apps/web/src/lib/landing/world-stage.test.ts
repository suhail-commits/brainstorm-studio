import { afterEach, describe, expect, it, vi } from "vitest";
import gsap from "gsap";
import { coveringWorldSize, createWorldFrame, getWorldMode, getWorldVisit, resetWorldStage, resumeWorldStage, setWorldMode, subscribeWorld, veilNode, worldCoversViewport, worldEntryPosition, worldNode } from "./world-stage";

// The animation writes only styles, so no browser or WebGL context is needed.
const element = () => ({ style: {}, getAnimations: () => [] }) as unknown as HTMLDivElement;

afterEach(() => {
  setWorldMode("idle");
  resumeWorldStage();
  veilNode.current = null;
  worldNode.current = null;
});

describe("globe handoff", () => {
  it("starts a new visit even when a cached page returns after the cover is already idle", () => {
    const before = getWorldVisit();
    const changed = vi.fn();
    const unsubscribe = subscribeWorld(changed);
    resetWorldStage();
    expect(getWorldVisit()).toBe(before + 1);
    expect(changed).toHaveBeenCalledOnce();
    setWorldMode("docked");
    expect(getWorldVisit()).toBe(before + 1);
    unsubscribe();
  });

  it("clears a pending cover on return and blocks stale paints until the globe is entered again", () => {
    const orb = element();
    const paper = element();
    const cancelOrb = vi.fn();
    const cancelPaper = vi.fn();
    orb.getAnimations = () => [{ cancel: cancelOrb } as unknown as Animation];
    paper.getAnimations = () => [{ cancel: cancelPaper } as unknown as Animation];
    worldNode.current = orb;
    veilNode.current = paper;
    setWorldMode("docked");
    const { frame, paint } = createWorldFrame(orb, 1800, 0);
    Object.assign(frame, { visible: true, paper: 1 });
    paint();
    setWorldMode("bridge");

    resetWorldStage();
    expect(getWorldMode()).toBe("idle");
    expect(cancelOrb).toHaveBeenCalledOnce();
    expect(cancelPaper).toHaveBeenCalledOnce();
    for (const node of [orb, paper]) {
      expect(node.style.opacity).toBe("0");
      expect(node.style.visibility).toBe("hidden");
    }
    paint();
    expect(orb.style.visibility).toBe("hidden");
    expect(paper.style.opacity).toBe("0");

    setWorldMode("docked");
    resumeWorldStage();
    // The old page never regains ownership, even after a fresh visit unlocks.
    paint();
    expect(orb.style.visibility).toBe("hidden");
    const fresh = createWorldFrame(orb, 544, 0);
    Object.assign(fresh.frame, { visible: true, paper: 0 });
    fresh.paint();
    expect(orb.style.visibility).toBe("visible");
    expect(orb.style.width).toBe("544px");
    expect(paper.style.visibility).toBe("hidden");
  });

  it("allows only one route push across competing callbacks and remounts", () => {
    setWorldMode("docked");
    const first = createWorldFrame(element(), 544, 0);
    const current = createWorldFrame(element(), 544, 0);
    expect(first.beginHandoff()).toBe(false);
    first.release();
    expect(getWorldMode()).toBe("docked");
    expect(current.beginHandoff()).toBe(true);
    first.release();
    current.release();
    expect(getWorldMode()).toBe("bridge");
    expect(current.beginHandoff()).toBe(false);
    setWorldMode("docked");
    expect(getWorldMode()).toBe("bridge");
    const duplicate = createWorldFrame(element(), 544, 0);
    expect(duplicate.beginHandoff()).toBe(false);
  });

  it("enters with its section before pinning and follows it back out on reverse scroll", () => {
    setWorldMode("docked");
    const orb = element();
    const { frame, paint } = createWorldFrame(orb, 544, 240);
    for (const [top, visible, y] of [
      [1000, false, 1000], [300, true, 300], [0, true, 0],
      [300, true, 300], [1000, false, 1000], [-900, false, 0],
    ] as const) {
      Object.assign(frame, worldEntryPosition(top, 900, 900));
      paint();
      expect(orb.style.visibility).toBe(visible ? "visible" : "hidden");
      expect(orb.style.transform).toBe(`translate(-50%, -50%) translate(240px, ${y}px)`);
    }
  });

  it.each([[1024, 768], [1440, 900], [1920, 1080], [1080, 1920]])(
    "covers every viewport corner at %i × %i despite COBE's canvas padding",
    (width, height) => {
      const visibleRadius = coveringWorldSize(width, height) * 0.8 / 2;
      const farthestCorner = Math.hypot(width / 2, height / 2);
      expect(visibleRadius).toBeGreaterThan(farthestCorner);
      // Navigation can start once the corners are covered, before the unused
      // final overscan/scroll hold. A smaller or hidden sphere must wait.
      const frame = { width: coveringWorldSize(width, height) * 0.95, x: 0, y: 0, visible: true };
      expect(worldCoversViewport(frame, width, height)).toBe(true);
      expect(worldCoversViewport({ ...frame, width: frame.width * 0.9 }, width, height)).toBe(false);
      expect(worldCoversViewport({ ...frame, visible: false }, width, height)).toBe(false);
      expect(worldCoversViewport({ ...frame, x: width / 2 }, width, height)).toBe(false);
      expect(worldCoversViewport({ ...frame, y: height / 2 }, width, height)).toBe(false);
    },
  );

  it("keeps the shared globe visible when GSAP reverts the old page", () => {
    setWorldMode("docked");
    const orb = element();
    const paper = element();
    veilNode.current = paper;
    const { frame, paint } = createWorldFrame(orb, 544, 240);
    frame.visible = true;
    let timeline!: gsap.core.Timeline;
    const context = gsap.context(() => {
      timeline = gsap.timeline({ paused: true, onUpdate: paint });
      timeline.to(frame, { width: 1800, x: 0, paper: 1, duration: 1 });
    });
    timeline.progress(1);
    expect(orb.style.opacity).toBe("1");
    expect(paper.style.opacity).toBe("1");
    const before = { ...orb.style };

    setWorldMode("bridge");
    context.revert();
    // Even an unexpected late scroll paint cannot expose the old homepage.
    frame.visible = false;
    frame.paper = 0;
    frame.y = 900;
    paint();
    expect(orb.style).toEqual(before);
    expect(paper.style.opacity).toBe("1");
  });

  it("can reverse the globe and backdrop before handing over", () => {
    setWorldMode("docked");
    const orb = element();
    const paper = element();
    veilNode.current = paper;
    const { frame, paint } = createWorldFrame(orb, 544, 240);
    Object.assign(frame, { width: 1800, x: 0, paper: 1, visible: true });
    paint();
    Object.assign(frame, { width: 544, x: 240, paper: 0, visible: false });
    paint();
    expect(orb.style.width).toBe("544px");
    expect(orb.style.visibility).toBe("hidden");
    expect(paper.style.visibility).toBe("hidden");
  });
});

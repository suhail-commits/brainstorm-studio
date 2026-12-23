import { describe, expect, it, vi } from "vitest";
import { captureMapPointer, centerMapCamera, resizeMapCamera, mapConnectionActive, mapPositionId, clampChatWidth, fitMapCamera, CHAT_CARD_RIGHT, CHAT_CARD_GAP } from "./workspace-layout";

describe("floating chat layout", () => {
  it("starts at 100% with the main idea centered in the visible map", () => {
    const camera = centerMapCamera({ x: 120, y: -40 }, { width: 1440, height: 800 }, 600);
    expect(camera).toEqual({ x: 300, y: 440, zoom: 1 });
    expect(camera.x + 120).toBe((1440 - 600) / 2);
  });
  it("preserves the selected zoom and relative pan when the canvas is resized", () => {
    const camera = { x: 200, y: 100, zoom: .7 };
    expect(resizeMapCamera(camera, { width: 800, height: 600 }, { width: 600, height: 700 }))
      .toEqual({ x: 100, y: 150, zoom: .7 });
  });
  it("captures a card gesture on its button so a click can reach the button", () => {
    const button = { setPointerCapture: vi.fn() };
    const target = { closest: vi.fn(() => button) };
    const container = { setPointerCapture: vi.fn() };
    captureMapPointer(target as unknown as Element, container as unknown as Element, true, 7);
    expect(target.closest).toHaveBeenCalledWith("button");
    expect(button.setPointerCapture).toHaveBeenCalledWith(7);
    expect(container.setPointerCapture).not.toHaveBeenCalled();
  });
  it("captures background panning on the canvas and uses a new position namespace", () => {
    const target = { closest: vi.fn() }, canvas = { setPointerCapture: vi.fn() };
    captureMapPointer(target as unknown as Element, canvas as unknown as Element, false, 4);
    expect(canvas.setPointerCapture).toHaveBeenCalledWith(4);
    expect(mapPositionId("topic-economics")).toBe("clusters:topic-economics");
  });
  it("highlights only edges connected to the hovered or focused card", () => {
    expect(mapConnectionActive("finding", "approach", "finding")).toBe(true);
    expect(mapConnectionActive("finding", "approach", "approach")).toBe(true);
    expect(mapConnectionActive("finding", "approach", "customer")).toBe(false);
    expect(mapConnectionActive("finding", "approach", null)).toBe(false);
  });
  it("limits resizing and leaves 400 pixels of visible map on smaller desktops", () => {
    expect(clampChatWidth(100, 1440)).toBe(340);
    expect(clampChatWidth(900, 1440)).toBe(650);
    expect(clampChatWidth(650, 1024)).toBe(576);
    expect(clampChatWidth(650, 901)).toBe(453);
    expect(clampChatWidth(480, 1440)).toBe(480);
  });

  it.each([340, 576, 650])("keeps all map cards clear of a %ipx chat card", (chatWidth) => {
    const points = [{ x: 300, y: 140 }, { x: 900, y: 140 }, { x: 300, y: 490 },
      { x: 900, y: 490 }, { x: 600, y: 320 }, { x: 130, y: 780 }, { x: 1075, y: 780 }];
    const viewport = { width: 1440, height: 812 };
    const inset = chatWidth + CHAT_CARD_RIGHT + CHAT_CARD_GAP;
    const camera = fitMapCamera(points, viewport, inset);
    for (const point of points) {
      expect(camera.x + (point.x - 142) * camera.zoom).toBeGreaterThanOrEqual(44);
      expect(camera.x + (point.x + 142) * camera.zoom).toBeLessThanOrEqual(viewport.width - inset - 44);
      expect(camera.y + (point.y - 92) * camera.zoom).toBeGreaterThanOrEqual(59);
      expect(camera.y + (point.y + 92) * camera.zoom).toBeLessThanOrEqual(viewport.height - 59);
    }
  });

  it("fits into the visible space on a 1024px desktop at maximum card width", () => {
    const inset = clampChatWidth(650, 1024) + CHAT_CARD_RIGHT + CHAT_CARD_GAP;
    const camera = fitMapCamera([{ x: 600, y: 320 }], { width: 1024, height: 680 }, inset);
    expect(camera.x + 600 * camera.zoom).toBe(200);
    expect(camera.x + 742 * camera.zoom).toBeLessThan(400);
  });

  it("recenters an unchanged map when the card grows", () => {
    const points = [{ x: 600, y: 320 }];
    const viewport = { width: 1440, height: 812 };
    const narrow = fitMapCamera(points, viewport, 340 + 48);
    const wide = fitMapCamera(points, viewport, 650 + 48);
    expect(wide.x + 600 * wide.zoom).toBe((1440 - 650 - 48) / 2);
    expect(wide.x).toBeLessThan(narrow.x);
  });

  it("supports an unobstructed canvas and an empty map", () => {
    expect(fitMapCamera([], { width: 1000, height: 600 })).toEqual({ x: 500, y: 300, zoom: 1 });
    const camera = fitMapCamera([{ x: 600, y: 320 }], { width: 1000, height: 600 });
    expect(camera.x + 600 * camera.zoom).toBe(500);
  });
});

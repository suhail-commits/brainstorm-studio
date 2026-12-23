import { afterEach, describe, expect, it, vi } from "vitest";
import { installLandingHistory } from "./landing-history";
import { createWorldFrame, getWorldMode, resumeWorldStage, setWorldMode } from "./world-stage";

function browserAt(path: string) {
  const location = Object.assign(new URL(path, "https://studio.test"), { reload: vi.fn() });
  const browser = Object.assign(new EventTarget(), {
    location,
    history: {
      scrollRestoration: "auto", length: 3, state: { router: "preserved" },
      pushState: vi.fn(),
      replaceState: vi.fn((_state: unknown, _title: string, url?: string | URL | null) => {
        if (url) location.href = String(url);
      }),
    },
    scrollY: 8000,
    scrollTo: vi.fn(() => { browser.scrollY = 0; }),
  });
  return browser;
}

afterEach(() => {
  setWorldMode("idle");
  resumeWorldStage();
});

describe("Back from workspace", () => {
  it("loads a fresh hero document and stops cached-router restoration on the first Back", () => {
    const browser = browserAt("/?ref=launch#example");
    const cleanup = installLandingHistory(browser as unknown as Window, () => "/workspace");
    const restoreCachedRouter = vi.fn();
    browser.addEventListener("popstate", restoreCachedRouter);
    setWorldMode("docked");
    const previous = createWorldFrame({ style: {} } as HTMLDivElement, 2400, 0);
    previous.beginHandoff();

    browser.dispatchEvent(new Event("popstate"));
    expect(browser.location.href).toBe("https://studio.test/?ref=launch#top");
    expect(browser.location.reload).toHaveBeenCalledOnce();
    expect(restoreCachedRouter).not.toHaveBeenCalled();
    expect(browser.history.length).toBe(3);
    expect(browser.history.pushState).not.toHaveBeenCalled();
    expect(browser.history.replaceState).toHaveBeenCalledOnce();
    expect(browser.history.replaceState.mock.calls[0]?.[0]).toBe(browser.history.state);
    expect(browser.history.scrollRestoration).toBe("manual");
    expect(browser.scrollY).toBe(0);
    expect(getWorldMode()).toBe("idle");
    expect(previous.beginHandoff()).toBe(false);
    cleanup();
  });

  it("recovers old duplicate workspace entries without needing a second Back", () => {
    const browser = browserAt("/workspace");
    const cleanup = installLandingHistory(browser as unknown as Window, () => "/workspace");
    browser.dispatchEvent(new Event("popstate"));
    expect(browser.location.href).toBe("https://studio.test/#top");
    expect(browser.location.reload).toHaveBeenCalledOnce();
    expect(browser.history.length).toBe(3);
    cleanup();
  });

  it("loads the hero when Back interrupts a pending globe push", () => {
    const browser = browserAt("/");
    const cleanup = installLandingHistory(browser as unknown as Window, () => "/");
    setWorldMode("docked");
    createWorldFrame({ style: {} } as HTMLDivElement, 2400, 0).beginHandoff();
    browser.dispatchEvent(new Event("popstate"));
    expect(browser.location.hash).toBe("#top");
    expect(browser.location.reload).toHaveBeenCalledOnce();
    expect(getWorldMode()).toBe("idle");
    cleanup();
  });

  it("leaves normal landing anchors and Forward into the workspace to the router", () => {
    for (const path of ["/#example", "/workspace"]) {
      const browser = browserAt(path);
      const cleanup = installLandingHistory(browser as unknown as Window, () => "/");
      const router = vi.fn();
      browser.addEventListener("popstate", router);
      browser.dispatchEvent(new Event("popstate"));
      expect(router).toHaveBeenCalledOnce();
      expect(browser.location.reload).not.toHaveBeenCalled();
      expect(browser.history.replaceState).not.toHaveBeenCalled();
      cleanup();
    }
  });

  it("does not intercept workspace finding-anchor history", () => {
    const browser = browserAt("/workspace#voice");
    const cleanup = installLandingHistory(browser as unknown as Window, () => "/workspace");
    browser.dispatchEvent(new Event("popstate"));
    expect(browser.location.reload).not.toHaveBeenCalled();
    cleanup();
  });
});

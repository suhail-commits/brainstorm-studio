import { getWorldMode, resetWorldStage, resumeWorldStage } from "./world-stage";

/** Return from the workspace with a fresh document, clearing the cached globe route. */
export function installLandingHistory(browser: Window, currentPath: () => string) {
  const restoration = browser.history.scrollRestoration;
  const restoreHome = () => {
    browser.history.scrollRestoration = "manual";
    resetWorldStage();
    const home = new URL(browser.location.href);
    home.pathname = "/";
    home.hash = "top";
    if (browser.location.pathname !== "/") home.search = "";
    // Replace the traversed entry, then reload; a hash change alone would keep
    // the same router cache and animation instances alive.
    browser.history.replaceState(browser.history.state, "", home);
    browser.scrollTo({ top: 0, left: 0, behavior: "instant" });
    browser.location.reload();
  };
  const onPopState = (event: PopStateEvent) => {
    const destination = browser.location.pathname;
    const fromWorkspace = currentPath() === "/workspace";
    // Older builds could leave duplicate workspace entries. Normalize that
    // identical-page traversal too, so a single Back reaches the hero.
    const duplicateWorkspace = destination === "/workspace" && !browser.location.hash && !browser.location.search;
    if ((fromWorkspace && (destination === "/" || duplicateWorkspace))
      || (destination === "/" && getWorldMode() === "bridge")) {
      event.stopImmediatePropagation();
      restoreHome();
    }
  };
  const onPageShow = (event: PageTransitionEvent) => {
    if (event.persisted && browser.location.pathname === "/") restoreHome();
  };
  const onInteraction = () => {
    if (browser.location.pathname === "/" && browser.scrollY <= 1) {
      browser.history.scrollRestoration = restoration;
      resumeWorldStage();
    }
  };
  browser.addEventListener("popstate", onPopState, true);
  browser.addEventListener("pageshow", onPageShow);
  for (const name of ["wheel", "pointerdown", "touchmove", "keydown"]) {
    browser.addEventListener(name, onInteraction, { capture: true, passive: true });
  }
  return () => {
    browser.history.scrollRestoration = restoration;
    browser.removeEventListener("popstate", onPopState, true);
    browser.removeEventListener("pageshow", onPageShow);
    for (const name of ["wheel", "pointerdown", "touchmove", "keydown"]) {
      browser.removeEventListener(name, onInteraction, true);
    }
  };
}

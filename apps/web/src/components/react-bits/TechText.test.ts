import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import TechText from "./TechText";

const render = (intro: string) => renderToStaticMarkup(createElement(TechText, {
  text: "Brainstorm",
  intro,
  style: { height: 180 },
}));

describe("TechText first paint", () => {
  it("hides the static name in server HTML before the opening animation", () => {
    const html = render("assemble");
    const fallback = html.match(/<span class="tech-text-fallback"[^>]*>/)?.[0];
    expect(fallback).toContain('style="visibility:hidden"');
    expect(html).toContain('aria-label="Brainstorm"');
    expect(html).toContain('<noscript><span class="tech-text-fallback" aria-hidden="true">Brainstorm</span></noscript>');
  });

  it("keeps the name immediately visible when there is no intro", () => {
    const html = render("none");
    const fallback = html.match(/<span class="tech-text-fallback"[^>]*>/)?.[0];
    expect(fallback).not.toContain("visibility:hidden");
    expect(html).not.toContain("<noscript>");
  });
});

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PROCESS_STEPS, RESEARCH_PATHS } from "../../lib/landing/process-story";
import { IdeaTimeline } from "./timeline";

describe("process story before animation initializes", () => {
  it("renders three readable static stages with no pinning or workspace interface", () => {
    const html = renderToStaticMarkup(createElement(IdeaTimeline));
    expect(html).toContain('id="how-it-works"');
    expect(html).not.toContain("data-animated");
    expect(html).toContain('class="process-scene-host" hidden=""');
    expect(html.match(/class="process-static-visual"/g)).toHaveLength(3);
    expect(html.match(/class="process-step"/g)).toHaveLength(3);
    for (const text of PROCESS_STEPS) expect(html).toContain(text);
    for (const { label } of RESEARCH_PATHS) expect(html).toContain(label);
    expect(html).toContain("Findings"); expect(html).toContain("Challenges");
    expect(html).not.toContain('aria-current="step"');
    expect(html).not.toContain("process-paper");
    expect(html).not.toContain("<button"); expect(html).not.toContain("<input"); expect(html).not.toContain("<iframe");
    expect(html).not.toContain("demo-chat"); expect(html).not.toContain("studio-map-node");
  });
  it("keeps decorative graphics outside the accessible explanation", () => {
    const html = renderToStaticMarkup(createElement(IdeaTimeline));
    expect(html.match(/data-process-graphic="(?:shared|static)" aria-hidden="true"/g)).toHaveLength(4);
    expect(html).toContain('aria-labelledby="process-heading"');
    expect(html).toContain("<ol");
  });
});

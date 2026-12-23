import { ParticleField } from "./particle-field";

/**
 * The marketing ground: ambient light, the particle field, paper grain.
 *
 * These three used to sit in the root layout, which meant every route got them
 * -- including the workspace, where a drifting field of particles behind a text
 * box is exactly the wrong signal. They are marketing chrome, so they belong to
 * the pages doing marketing: the landing page and the shareable verdict, both
 * of which are things a visitor reads. `/workspace` renders none of it and
 * starts from plain paper, which is most of what makes it feel like a tool
 * rather than one more section.
 *
 * All three are fixed and never intercept clicks, so they can be rendered from
 * inside a page's tree and still sit under everything in it.
 */
export function PageAtmosphere({ quiet = false }: { quiet?: boolean }) {
  return (
    <>
      {/* The workspace keeps the grain but drops the ambient wash: a gradient
          behind a working surface is decoration competing with content. */}
      {quiet ? null : <div className="ambient" aria-hidden />}
      <ParticleField quiet={quiet} />
      <div className="grain" aria-hidden />
    </>
  );
}

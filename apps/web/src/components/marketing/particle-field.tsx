"use client";

import { Particles } from "@/components/magic/particles";
import { usePrefersReducedMotion } from "@/lib/landing/motion";

/**
 * The particle layer, for the whole app.
 *
 * Mounted once in the root layout as a single `fixed` viewport-sized canvas
 * rather than per section. That distinction is the whole design: one canvas
 * means one animation loop and a constant particle count no matter how long the
 * page is, where per-section instances would mean a separate loop for each and a
 * cost that grows as the page does.
 *
 * Being fixed also means it does not scroll. The field sits still while content
 * moves over it, which reads as depth -- the page passing in front of something
 * -- rather than as a texture glued to the background.
 *
 * Density and alpha are set for the *occluded* case, not the open one. Because
 * the layer is fixed, its particles hold a fixed set of screen positions -- and
 * below the fold most of those positions sit behind an opaque block: the
 * exhibit panel, every paper card, every sunk surface. Only the ones landing in
 * the gaps are ever seen.
 *
 * Tuned for the hero, where nothing covers it, the field disappears everywhere
 * else. So the count is high enough that a useful number survive the gaps, and
 * the alpha floor is above the visible threshold rather than at it. Neutral
 * charcoal dots keep the texture visible against the white ground.
 *
 * Clustering is on. A third of the particles drift toward three slow-moving
 * points, and the ones that end up near each other get a faint line for as long
 * as that lasts. Full cycles take two to three minutes, so nothing about it is
 * apparent on arrival -- which is the point. It replaced two attempts at a brain
 * illustration, both of which said "thinking" so loudly and so immediately that
 * there was nothing left to notice.
 */
/**
 * `quiet` is the workspace's setting: the same field, a third of the density,
 * half the contrast and no clustering.
 *
 * Same visual DNA, dialled down -- because the landing page's job is to be
 * atmospheric and the workspace's job is to be read over. The linking lines go
 * entirely: they are the most eye-catching thing the field does, and anything
 * that catches the eye behind a paragraph of evidence is working against it.
 */
export function ParticleField({ quiet = false }: { quiet?: boolean }) {
  const reduced = usePrefersReducedMotion();
  if (reduced) return null;

  if (quiet) {
    return (
      <Particles
        className="fixed inset-0 z-[2]"
        quantity={54}
        staticity={110}
        ease={90}
        size={1}
        color="#404040"
        alphaRange={[0.16, 0.34]}
        vy={-0.006}
        linkDistance={0}
        linkAlpha={0}
      />
    );
  }

  return (
    <Particles
      className="fixed inset-0 z-[2]"
      quantity={160}
      staticity={80}
      ease={70}
      size={1.2}
      color="#404040"
      alphaRange={[0.4, 0.85]}
      vy={-0.012}
      cluster
      clusterCount={3}
      clusterRadius={110}
      linkDistance={72}
      linkAlpha={0.45}
    />
  );
}

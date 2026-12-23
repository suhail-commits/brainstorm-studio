export const PROCESS_STEPS = ["Describe your idea.", "We research the market.", "Explore the findings."] as const;
export const PROCESS_WORDS = ["I", "have", "an", "idea…"] as const;
export const PROCESS_LETTERS = [..."Your idea"];
// Give the opening sentence its own reading band before it becomes Your idea.
export const PROCESS_STAGE_POSES = [.2, .39, .68, 1] as const;
export const PROCESS_ACCENTS = ["#315f73", "#69d9d9", "#a695dc", "#df65a8", "#e9a26d", "#4da79d"] as const;
export const RESEARCH_PATHS = [
  { label: "Competition", x: 160, y: 160 }, { label: "Customers", x: 500, y: 75 },
  { label: "Prices", x: 840, y: 160 }, { label: "Funding", x: 160, y: 440 },
  { label: "Market", x: 500, y: 525 }, { label: "Delivery", x: 840, y: 440 },
] as const;

const clamp = (value: number) => Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
const mix = (a: number, b: number, amount: number) => a + (b - a) * amount;
const ramp = (progress: number, start: number, end: number) => {
  const value = clamp((progress - start) / (end - start));
  return value * value * (3 - 2 * value);
};

/** One projection of scroll position; no latches, timers or scroll-direction state. */
export function processStoryFrame(value: number) {
  const p = clamp(value), assemble = ramp(p, .24, .38), spread = ramp(p, .43, .62), gather = ramp(p, .74, .91);
  const research = ramp(p, .4, .48), findings = ramp(p, .8, .9);
  const captions = [1 - research, research * (1 - findings), findings];
  return {
    stage: captions.indexOf(Math.max(...captions)), captions,
    sentence: PROCESS_WORDS.map((_, index) => ramp(p, index * .055, index * .055 + .025) * (1 - ramp(p, .24, .3))),
    core: { opacity: ramp(p, .26, .37) * (1 - ramp(p, .74, .85)), scale: 1 - .42 * spread },
    letters: PROCESS_LETTERS.map((_, index) => ({ x: ((index % 3) - 1) * 65 * (1 - assemble),
      y: (index % 2 ? -52 : 44) * (1 - assemble), rotation: (index % 2 ? 13 : -11) * (1 - assemble) })),
    routes: RESEARCH_PATHS.map((item, index) => {
      const x = mix(mix(500, item.x, spread), index % 2 ? 700 : 300, gather);
      const y = mix(mix(300, item.y, spread), 300 + (index - 2.5) * 9, gather);
      return { x, y, opacity: ramp(p, .42 + index * .022, .5 + index * .022) * (1 - ramp(p, .74, .86)),
        draw: ramp(p, .42 + index * .022, .5 + index * .022),
        lineOpacity: ramp(p, .42, .5) * (1 - ramp(p, .8, .92)),
        path: `M500 300 C${mix(500, x, .35)} ${300 - (index < 3 ? 65 : -65)},${mix(500, x, .75)} ${y},${x} ${y}` };
    }),
    results: [0, 1].map((index) => ({ opacity: ramp(p, .81 + index * .02, .9 + index * .02),
      y: 24 * (1 - ramp(p, .81 + index * .02, .9 + index * .02)) })),
    field: .3 + .7 * spread * (1 - gather),
  };
}

/** Decorative attraction only, bounded to six pixels and a finite influence radius. */
export function processPointerResponse(dx: number, dy: number, radius = 150) {
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || !Number.isFinite(radius) || radius <= 0) return { x: 0, y: 0, strength: 0 };
  const distance = Math.hypot(dx, dy), strength = clamp(1 - distance / radius);
  const scale = distance ? Math.min(6, distance * .06) / distance * strength : 0;
  return { x: dx * scale, y: dy * scale, strength };
}

export const processMotionRunning = (visible: boolean, documentHidden: boolean, reduced: boolean) => visible && !documentHidden && !reduced;

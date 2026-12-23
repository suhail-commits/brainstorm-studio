/**
 * Each scene uses the first 70% of its scroll band to arrive, then holds still
 * for the remaining 30%. Position is the only clock: no queued work can keep
 * advancing after scrolling stops or carry unfinished content offscreen.
 */
export function scrollStoryFrame(value: number, poses: readonly [number, ...number[]]) {
  const scroll = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  const stage = Math.min(poses.length - 1, Math.floor(scroll * poses.length));
  const amount = Math.min(1, (scroll * poses.length - stage) / .7);
  // Individual story elements already ease their fades and movement. A second
  // ease here compressed that movement into a quick burst between long pauses.
  const from = stage === 0 ? 0 : poses[stage - 1]!;
  return { stage, progress: from + (poses[stage]! - from) * amount };
}

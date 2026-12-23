import type { Dossier, Validation } from "@brainstorm/shared";
import { dogWalkingExample } from "./example-story";

export type DemoFindingId = "competition" | "customers" | "trust";
export interface DemoFinding {
  id: DemoFindingId;
  label: string;
  text: string;
  explanation: string;
  evidence: { id: string; quote: string; label: string }[];
  x: number;
  y: number;
}
export const DEMO_MESSAGES = [
  { role: "You", text: "An app for dog walkers." },
  { role: "Studio", text: "Who would use it?" },
  { role: "You", text: "Busy dog owners who need a regular walker." },
  { role: "Studio", text: "Let’s look at the alternatives and what owners care about." },
] as const;
export const DEMO_STEPS = [
  { title: "Conversation" }, { title: "Idea map" }, { title: "Research" }, { title: "Evidence" },
] as const;
export const DEMO_STAGE_POSES = [.21, .42, .74, .84, 1] as const;

/** Only illustrative fixtures, never a live workspace or live source links. */
export function workspaceDemoFindings(validation: Validation, dossier: Dossier): DemoFinding[] {
  const example = dogWalkingExample(validation, dossier);
  if (validation.marketId !== dossier.marketId || dossier.marketId !== "mkt_dogwalking") return [];
  const source = (ids: string[]) => dossier.evidence.filter((item) => ids.includes(item.id)).map((item) => ({
    id: item.id, quote: item.quote, label: item.kind === "competitor" ? `Sample product: ${item.name}` : "Sample customer account",
  }));
  const products = dossier.evidence.filter((item) => item.kind === "competitor");
  const finding = example.rows.find((row) => row.id === "finding");
  const next = example.rows.find((row) => row.id === "next");
  const review = example.rows.find((row) => row.id === "review");
  const result: DemoFinding[] = [];
  if (products.length) result.push({ id: "competition", label: "Competition", text: "Other ways to book a walk.",
    explanation: "This example compares existing ways to find and book a dog walker.", evidence: source(products.map((item) => item.id)), x: 105, y: 240 });
  if (finding) result.push({ id: "customers", label: "Customer needs", text: finding.text,
    explanation: finding.text, evidence: source(finding.evidenceIds), x: 510, y: 155 });
  if (next && review) result.push({ id: "trust", label: "Trust concern", text: "How can owners judge a walker’s experience?",
    explanation: next.text, evidence: source(review.evidenceIds), x: 510, y: 365 });
  return result;
}

const clamp = (value: number) => Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
function reveal(progress: number, start: number, end: number) {
  const value = clamp((progress - start) / (end - start));
  return value * value * (3 - 2 * value);
}
/** A pure scroll projection: forward, backward and deep-link jumps produce the same scene. */
export function workspaceDemoFrame(value: number) {
  const p = clamp(value);
  const focus = reveal(p, .7, .78) * (1 - reveal(p, .86, .92));
  const cursor = reveal(p, .68, .76);
  return {
    phase: p >= .92 ? 4 : p >= .75 ? 3 : p >= .43 ? 2 : p >= .28 ? 1 : 0,
    interactive: p >= .92,
    messages: [[.02, .12], [.12, .21], [.22, .31], [.42, .5]].map(([start, end]) => reveal(p, start!, end!)),
    nodes: { idea: reveal(p, .12, .26), customer: reveal(p, .28, .4), competition: reveal(p, .43, .53),
      customers: reveal(p, .52, .62), trust: reveal(p, .61, .71) },
    detail: reveal(p, .77, .81) * (1 - reveal(p, .87, .92)),
    cursor: { opacity: reveal(p, .68, .71) * (1 - reveal(p, .8, .84)), x: 570 - 118 * cursor, y: 420 - 45 * cursor },
    camera: { x: -8 * focus, y: -5 * focus, scale: 1 + .015 * focus },
    highlight: p >= .72 && p < .92,
  };
}

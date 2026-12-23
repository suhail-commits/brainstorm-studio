import type { Dossier, Validation } from "@brainstorm/shared";

export type ExamplePart = "review" | "finding" | "next";
export type ExampleRow = { id: ExamplePart; label: string; text: string; evidenceIds: string[] };

export const SAMPLE_REVIEW = "My walker had never handled a reactive dog and nothing in the profile said so.";
const TRUST_THEME = "you cannot tell if the dog walker is any good";

/** Build the landing example only from claims verified in its saved report. */
export function dogWalkingExample(validation: Validation, dossier: Dossier) {
  const matching = validation.marketId === "mkt_dogwalking" && validation.marketId === dossier.marketId;
  const evidenceIds = [...new Set(matching && validation.redirect?.theme === TRUST_THEME
    ? validation.redirect.evidenceIds : [])].filter((id) => (
    validation.citedEvidenceIds.includes(id) && dossier.evidence.some((row) => (
      row.id === id && row.kind === "complaint" && row.theme === TRUST_THEME
    ))
  ));
  const review = dossier.evidence.find((row) => evidenceIds.includes(row.id) && row.quote.includes(SAMPLE_REVIEW));
  const rows: ExampleRow[] = [];
  if (review) rows.push({ id: "review", label: "Sample review", text: SAMPLE_REVIEW, evidenceIds: [review.id] });
  if (evidenceIds.length) {
    rows.push(
      { id: "finding", label: "Finding", text: "Owners struggle to judge who they can trust.", evidenceIds },
      { id: "next", label: "Possible next step", text: "Explore better ways to prove a walker’s experience.", evidenceIds },
    );
  }
  return { href: `/v/${validation.id}`, idea: "An app for dog walkers.", rows };
}


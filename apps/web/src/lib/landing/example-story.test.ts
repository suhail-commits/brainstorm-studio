import { describe, expect, it } from "vitest";
import { DOG_DOSSIER, DOG_VALIDATION } from "../../fixtures/sample";
import { dogWalkingExample, SAMPLE_REVIEW } from "./example-story";

describe("dog-walking sample evidence", () => {
  it("uses a verbatim review and resolves all report citations", () => {
    const example = dogWalkingExample(DOG_VALIDATION, DOG_DOSSIER);
    expect(example.rows.map((row) => row.id)).toEqual(["review", "finding", "next"]);
    const review = example.rows[0]!;
    expect(review.text).toBe(SAMPLE_REVIEW);
    const source = DOG_DOSSIER.evidence.find((row) => row.id === review.evidenceIds[0]);
    expect(source?.quote).toContain(review.text);
    for (const row of example.rows) {
      expect(row.evidenceIds.length).toBeGreaterThan(0);
      for (const id of row.evidenceIds) {
        expect(DOG_VALIDATION.citedEvidenceIds).toContain(id);
        expect(DOG_DOSSIER.evidence.some((evidence) => evidence.id === id)).toBe(true);
      }
    }
  });

  it("drops unsupported claims when citations or matching evidence disappear", () => {
    expect(dogWalkingExample({ ...DOG_VALIDATION, citedEvidenceIds: [] }, DOG_DOSSIER).rows).toEqual([]);
    expect(dogWalkingExample(DOG_VALIDATION, { ...DOG_DOSSIER, evidence: [] }).rows).toEqual([]);
    expect(dogWalkingExample({ ...DOG_VALIDATION, redirect: null }, DOG_DOSSIER).rows).toEqual([]);
    expect(dogWalkingExample(DOG_VALIDATION, { ...DOG_DOSSIER, marketId: "other" }).rows).toEqual([]);
  });

  it("omits a quote that no longer matches its source without inventing a replacement", () => {
    const dossier = { ...DOG_DOSSIER, evidence: DOG_DOSSIER.evidence.map((row) => ({ ...row, quote: "Different source text." })) };
    expect(dogWalkingExample(DOG_VALIDATION, dossier).rows.map((row) => row.id)).toEqual(["finding", "next"]);
  });
});

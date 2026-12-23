import { z } from "zod";

export const ResearchArea = z.enum(["competition", "customers", "money", "practicality", "market"]);
export type ResearchArea = z.infer<typeof ResearchArea>;

/** Separate from verdict evidence: funding is context, never a score. */
export const ResearchFinding = z.object({
  id: z.string(),
  questionId: z.string(),
  kind: z.enum(["fact", "customer_account", "price", "cost", "funding_round", "valuation", "requirement", "market_size", "market_trend", "market_context"]),
  stance: z.enum(["supporting", "challenging", "neutral"]),
  sourceRole: z.enum(["primary", "customer", "secondary", "unknown"]),
  // Render the verified words rather than an unchecked model summary.
  quote: z.string().min(8),
  url: z.string().url(),
  company: z.string().optional(),
  reportedDate: z.string().optional(),
  // Keep disclosed numbers as quoted text. Never invent totals or current values.
  amount: z.string().optional(),
  currency: z.string().optional(),
  investors: z.array(z.string()).optional(),
  retrievedAt: z.coerce.date(),
  title: z.string().optional(),
  publisher: z.string().optional(),
  publishedAt: z.coerce.date().optional(),
  geography: z.string().optional(),
  measurementDate: z.string().optional(),
  collectionMethod: z.enum(["web", "world_bank", "hacker_news"]).optional(),
  discussionId: z.string().optional(),
  // Extra citations are corroboration of the same claim, not independent events.
  supportingSources: z.array(z.object({ url: z.string().url(), quote: z.string(),
    sourceRole: z.enum(["primary", "customer", "secondary", "unknown"]),
    publishedAt: z.coerce.date().optional() })).optional(),
});
export type ResearchFinding = z.infer<typeof ResearchFinding>;

export const ResearchQuestion = z.object({
  id: z.string(),
  area: ResearchArea,
  question: z.string(),
  critical: z.boolean(),
  status: z.enum(["unchecked", "unknown", "partial", "answered", "mixed", "retrieval_failed"]),
  searches: z.number().int().nonnegative(),
  findingIds: z.array(z.string()),
  coverage: z.array(z.object({ id: z.string(), question: z.string(),
    status: z.enum(["unchecked", "unknown", "partial", "answered", "retrieval_failed"]),
    searches: z.number().int().nonnegative(), findingIds: z.array(z.string()),
    gap: z.string().optional() })).optional(),
});
export type ResearchQuestion = z.infer<typeof ResearchQuestion>;

export const ResearchStopReason = z.enum([
  "complete", "no_progress", "credit_limit", "monthly_limit", "time_limit", "cancelled", "source_error",
]);
export type ResearchStopReason = z.infer<typeof ResearchStopReason>;

export const ResearchReport = z.object({
  version: z.literal(1),
  questions: z.array(ResearchQuestion),
  findings: z.array(ResearchFinding),
  stopReason: ResearchStopReason,
  creditsReserved: z.number().nonnegative(),
  creditLimit: z.number().nonnegative(),
  elapsedMs: z.number().nonnegative(),
  errors: z.array(z.string()),
  asOf: z.coerce.date(),
});
export type ResearchReport = z.infer<typeof ResearchReport>;

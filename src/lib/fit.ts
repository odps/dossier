import { z } from "zod";

import { addUp, FACTORS, fitLines, LOCATION_FITS, SALARY_FITS, SENIORITY_FITS, WARNING_CODES, type Breakdown, type FactorAnswers } from "@/lib/scoring/factors";

// How well a posting fits a profile (#208, E16-2, E25): a score, with why.
// Shared by Positions, New application and the Agent screen. A score from the
// engine (E25) has its breakdown, one written in Claude chat too; one from
// before it has only its reasons and red flags.

export type PostingFit = {
  score: number;
  reasons: string[];
  redFlags: string[];
  /** How it adds up (E25-6); null for a score without one. */
  breakdown?: Breakdown | null;
};

/** (Xperia fork) What a score keeps beside its points: what the odds need, warnings and the second look. */
export type FitExtra = Pick<Breakdown, "context" | "warnings" | "verified" | "lowered" | "verdict">;

/** A scoring model's answers, added up (E25-1), with the breakdown also as plain lines. */
export function fitFromAnswers(answers: FactorAnswers, { aiInstructions = [], extra = {} }: { aiInstructions?: string[]; extra?: FitExtra } = {}): PostingFit {
  const { score, breakdown: added } = addUp(answers);
  // Lines of the posting aimed at AI tools (Xperia) don't change the score, but they're worth seeing.
  const breakdown: Breakdown = { ...added, ...(aiInstructions.length > 0 ? { aiInstructions } : {}), ...extra };
  return { score, ...fitLines(breakdown), breakdown };
}

const factorIds = FACTORS.map((factor) => factor.id) as [Breakdown["factors"][number]["factor"], ...Breakdown["factors"][number]["factor"][]];

/** A stored breakdown (PostingScore.breakdown), or null for anything else. */
export const breakdownSchema = z.object({
  factors: z.array(z.object({ factor: z.enum(factorIds), points: z.number(), max: z.number(), reason: z.string() })),
  cap: z.object({ at: z.number(), reason: z.string() }).nullable(),
  requirements: z.array(
    z.object({ text: z.string(), mustHave: z.boolean(), covered: z.boolean(), evidence: z.string().nullable(), skill: z.string().nullable().optional(), partial: z.boolean().optional() }),
  ),
  salary: z.object({ fit: z.enum(SALARY_FITS), reason: z.string() }).optional(),
  aiInstructions: z.array(z.string()).optional(),
  // (Xperia fork) Optional, so scores from before these still read; unknown keys are dropped, so each must be here to be kept.
  context: z
    .object({
      seniority: z.enum(SENIORITY_FITS),
      location: z.enum(LOCATION_FITS),
      thin: z.boolean(),
      relevantMonths: z.number().nullable(),
      relevantGuessed: z.boolean(),
      paidMonths: z.number(),
    })
    .optional(),
  warnings: z.array(z.object({ code: z.enum(WARNING_CODES), text: z.string(), quote: z.string().optional() })).optional(),
  verified: z.boolean().optional(),
  lowered: z.array(z.object({ text: z.string(), from: z.enum(["covered", "partly"]), to: z.enum(["partly", "missing"]), why: z.string() })).optional(),
  verdict: z.string().optional(),
});

export const breakdownOf = (stored: unknown): Breakdown | null => breakdownSchema.nullable().catch(null).parse(stored ?? null);

/** What scored it before the engine (E25): the AI model's score-posting@1 or @2, or Jev's first version. */
export const isOlderScore = (scoredWith: string) => /^(score-posting@[12]|score-posting-jev@1)\b/.test(scoredWith);

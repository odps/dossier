/* eslint-disable @typescript-eslint/no-unused-vars -- TODO(F1): stubs, with their final signatures. */

import type { FitWarning } from "./factors";
import type { ScoringPosting } from "./questions";

// (Xperia fork) What's worth knowing about a posting before applying: an
// agency, a contractor's job, pay below what's expected. Found in code, each
// with the words that say so; none changes the score.

export function postingWarnings(posting: ScoringPosting, context: { salaryMin: number | null; currency: string; now: Date }): FitWarning[] {
  return [];
}

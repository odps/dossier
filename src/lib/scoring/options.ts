/* eslint-disable @typescript-eslint/no-unused-vars -- TODO(F1): stubs, with their final signatures. */

import type { Breakdown } from "./factors";

// (Xperia fork) The odds: the user's real chances with a posting, 1 to 10,
// from a score's breakdown. Worked out when it's read, so scores from before
// get one too, with no AI.

/** `ceiling` is what held it down, with why; `gaps` the must-haves not covered; `askedYears` the most years they ask for. */
export type Odds = { score: number; ceiling: { at: number; reason: string } | null; gaps: string[]; askedYears: number | null };

/** The odds a breakdown gives, or null when they can't be judged. */
export function oddsOf(breakdown: Breakdown | null | undefined): Odds | null {
  return null;
}

import "server-only";

/* eslint-disable @typescript-eslint/no-unused-vars -- TODO(F6): stubs, with their final signatures. */

import type { PreparationStage, PreparedAnswer, Review } from "./types";

// (Xperia fork) Applications made ready, in the database. The review and the
// answers are encrypted (PREPARATION in src/lib/secrets.ts); one that can't
// be read counts as missing, so it's made again.

export async function loadPreparation(applicationId: string): Promise<{
  stage: PreparationStage;
  review: Review | null;
  answers: PreparedAnswer[];
  formUrl: string;
  approvedAt: Date | null;
  filledAt: Date | null;
} | null> {
  return null;
}

export async function saveAnswers(applicationId: string, answers: readonly PreparedAnswer[], answeredWith: string): Promise<void> {}

export async function saveReview(applicationId: string, review: Review, reviewedWith: string): Promise<void> {}

/** Works out where it stands again: "needs-you" while something required or a doubt waits for the user, else "ready". */
export async function restage(applicationId: string): Promise<PreparationStage> {
  return "queued";
}

/** Puts the user's answer to a form's question in every application not sent that waits for it; gives their ids. */
export async function applyFormAnswer(questionKey: string, answer: string): Promise<string[]> {
  return [];
}

/** Deletes what's encrypted of applications sent or closed more than 90 days ago; gives how many. */
export async function purgePreparations(now: Date = new Date()): Promise<number> {
  return 0;
}

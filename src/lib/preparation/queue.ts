import "server-only";

/* eslint-disable @typescript-eslint/no-unused-vars -- TODO(F6): stubs, with their final signatures. */

import type { QuestionView } from "@/lib/questions/types";
import type { FitWarning } from "@/lib/scoring/factors";

import type { FormSourceId, PreparationStage, PreparedAnswer, Review } from "./types";

// (Xperia fork) "Ready to validate" (/queue): the applications made ready,
// and the questions only the user can answer.

export type QueueItem = {
  applicationId: string;
  role: string;
  company: string;
  /** 1 to 10 (src/lib/scoring/options.ts). */
  odds: number | null;
  verdict: string;
  warnings: FitWarning[];
  /** The employer no longer lists it. */
  closed: boolean;
  deadline: string | null;
  stage: PreparationStage;
  formSource: FormSourceId | "";
  /** Where "Open the form" goes. */
  openUrl: string;
  /** Its only link is to a site Dossier never fills: the answers are to copy. */
  copyOnly: boolean;
  /** A draft of the job agent's, not approved yet. */
  fromAgent: boolean;
  answers: PreparedAnswer[];
  review: Review | null;
  /** Its own: claims in its documents to confirm. */
  questions: QuestionView[];
  approvedAt: string | null;
  filledAt: string | null;
};

/** `questions` are the shared ones; `roles` the profiles whose relevant roles the user hasn't said. */
export async function loadQueue(now: Date = new Date()): Promise<{
  items: QueueItem[];
  questions: QuestionView[];
  roles: { profileId: string; profileName: string; options: { id: string; label: string; guessed: boolean }[] }[];
}> {
  return { items: [], questions: [], roles: [] };
}

/** For the menu's count, without decrypting anything. */
export async function countQueue(now: Date = new Date()): Promise<{ ready: number; questions: number }> {
  return { ready: 0, questions: 0 };
}

import "server-only";

/* eslint-disable @typescript-eslint/no-unused-vars -- TODO(F4): stubs, with their final signatures. */

import type { AnswerLevel } from "./types";

/**
 * (Xperia fork) What the user's answer does: a fact in the profile or the
 * application, a safer text in a document, or an answer in every form that
 * waits for it. `factText` is the fact as the user saw it before saving;
 * null saves none.
 */
export async function resolveQuestion(input: {
  id: string;
  level: AnswerLevel;
  text: string;
  factText: string | null;
  saveAs: "profile" | "application" | null;
  addSkill: boolean;
}): Promise<void> {
  throw new Error("resolveQuestion: not implemented");
}

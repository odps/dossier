/* eslint-disable @typescript-eslint/no-unused-vars -- TODO(F4): stubs, with their final signatures. */

import type { StyleFinding } from "@/lib/ai/style-check";
import type { Extracted, Match, Unit } from "@/lib/application-data";
import type { Review } from "@/lib/preparation/types";
import type { ProfileData } from "@/lib/profile";

import type { Task } from "./prompt-parts";

// (Xperia fork) One look at an application's documents before the user
// validates them: what isn't true to the profile, what a technical recruiter
// would ask, and the style. What it changes or quotes is checked in code.

export const REVIEW_APPLICATION_VERSION = "review-application@1";

export type ReviewInput = {
  profile: ProfileData;
  extracted: Extracted;
  match: Match | null;
  facts: string[];
  /** The posting as pasted. */
  posting: string;
  resume: Unit[];
  letter: Unit[];
  /** What the fact guard flagged, by unit. */
  flags: { unitId: string; terms: string[] }[];
  style: StyleFinding[];
  studyLanguage: string;
};
export type ReviewOutput = {
  edits: { document: "RESUME" | "COVER_LETTER"; unitId: string; text: string; why: string }[];
  /** Claims only the user can confirm; `safeText` is the unit without the claim. */
  confirm: { document: "RESUME" | "COVER_LETTER"; unitId: string; quote: string; question: string; why: string; safeText: string }[];
  hardQuestions: Review["hardQuestions"];
  missed: Review["missed"];
  summary: string;
};

export const reviewApplication: Task<ReviewInput, ReviewOutput> = async (provider, input, options) => {
  throw new Error("review-application: not implemented");
};

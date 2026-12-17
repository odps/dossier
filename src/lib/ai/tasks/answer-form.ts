/* eslint-disable @typescript-eslint/no-unused-vars -- TODO(F6): stubs, with their final signatures. */

import type { Extracted } from "@/lib/application-data";
import type { ProfileData } from "@/lib/profile";

import type { Task } from "./prompt-parts";

// (Xperia fork) The questions of an application form, answered together from
// the profile, the posting and the facts for the application. A question the
// profile can't answer comes back empty, with what's missing.

export const ANSWER_FORM_VERSION = "answer-form@1";

export type FormQuestion = { id: string; label: string; description: string; options: string[]; maxLength: number | null };
export type AnswerFormInput = {
  profile: ProfileData;
  extracted: Extracted;
  facts: string[];
  posting: string;
  /** At most 20. */
  questions: FormQuestion[];
};
/** `value` is a text or one of the options, "" when it can't be answered; `evidence` what in the profile backs it. */
export type FormAnswerDraft = { id: string; value: string; evidence: string; missing: string };

export const answerForm: Task<AnswerFormInput, FormAnswerDraft[]> = async (provider, input, options) => {
  throw new Error("answer-form: not implemented");
};

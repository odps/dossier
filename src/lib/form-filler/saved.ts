import { z } from "zod";

// (Xperia fork) Answers the user saves in Form filler for questions the
// profile doesn't hold: how they usually heard of a job, the work permit
// questions, and the diversity questions, which Dossier leaves alone until
// the user saves an answer for them. Stored encrypted (form-filler/settings.ts).

const text = (max: number) => z.string().trim().max(max).catch("");
const yesNo = z.enum(["", "yes", "no"]).catch("");

export const savedAnswersSchema = z.object({
  howDidYouHear: text(200),
  /** "Will you need visa sponsorship?": the same for every job, so the window asks the user to check it. */
  sponsorship: yesNo,
  /** "Are you authorized to work…?" */
  workAuthorization: yesNo,
  gender: text(120),
  ethnicity: text(120),
  disability: text(120),
  veteran: text(120),
});
export type SavedAnswers = z.infer<typeof savedAnswersSchema>;

export const NO_SAVED_ANSWERS: SavedAnswers = savedAnswersSchema.parse({});

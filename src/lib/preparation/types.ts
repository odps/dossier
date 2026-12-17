import { z } from "zod";

// (Xperia fork) An application made ready for the user to validate: the
// review of its documents and its form's answers. Shared by the server and
// the screens. Dossier never sends any of it.

/** Where it stands: waiting, under way, waiting for the user's answers, ready, or failed. */
export const PREPARATION_STAGES = ["queued", "preparing", "needs-you", "ready", "failed"] as const;
export type PreparationStage = (typeof PREPARATION_STAGES)[number];

/** Where a form's questions come from; BROWSER is any form only the bookmarklet can read. */
export const FORM_SOURCES = ["GREENHOUSE", "WORKABLE", "BROWSER"] as const;
export type FormSourceId = (typeof FORM_SOURCES)[number];

/** What Preparation.reviewEnc holds. */
export const reviewSchema = z.object({
  at: z.string(),
  /** Of the texts as the review left them, to tell when they changed since. */
  textsHash: z.string(),
  summary: z.string().max(600),
  /** How many parts the review changed. */
  changed: z.number().int().min(0),
  /** What an interviewer may well ask, with an honest answer; `honestGap` when that's "I haven't done it". */
  hardQuestions: z.array(z.object({ question: z.string().max(300), why: z.string().max(300), answer: z.string().max(1200), honestGap: z.boolean() })).max(6),
  /** What the profile shows for this job and the documents leave out. */
  missed: z.array(z.object({ quote: z.string().max(400), suggestion: z.string().max(400), unitId: z.string().nullable() })).max(3),
});
export type Review = z.infer<typeof reviewSchema>;

/** One answer in Preparation.answersEnc, for one field of the form. */
export const preparedAnswerSchema = z.object({
  /** The field it's for (answerRef in src/lib/form-filler/prepared.ts); label and options normalised. */
  ref: z.object({ name: z.string(), htmlId: z.string(), label: z.string(), kind: z.string(), options: z.string() }),
  value: z.string().max(4000),
  values: z.array(z.string()).max(50).optional(),
  by: z.enum(["profile", "saved", "ai", "user"]),
  /** The user should look at it. */
  review: z.boolean(),
  required: z.boolean(),
  evidence: z.string().max(400),
  /** What's needed to answer it, when there's no answer. */
  missing: z.string().max(500),
  /** The shared Question this one waits for or was answered by. */
  questionKey: z.string().max(200).nullable(),
});
export type PreparedAnswer = z.infer<typeof preparedAnswerSchema>;

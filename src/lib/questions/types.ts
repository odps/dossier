import { z } from "zod";

// (Xperia fork) What only the user can answer, asked once: a skill postings
// keep asking for, a claim in a document, a form's question. Shared by the
// server and the screens.

export const QUESTION_KINDS = ["skill", "confirm", "form"] as const;
/** For a skill: used in a job, in a project of their own, in a proof of concept, or not at all. For a claim: yes, no or not quite. A form's answer is a text. */
export const ANSWER_LEVELS = ["job", "personal", "poc", "none", "yes", "no", "nuance", "text"] as const;
export type QuestionKind = (typeof QUESTION_KINDS)[number];
export type AnswerLevel = (typeof ANSWER_LEVELS)[number];

/** What each kind needs besides its text. */
export const questionDataSchema = z.object({
  // skill: which one, for which profile, and who asks for it.
  skill: z.string().optional(),
  profileId: z.string().optional(),
  companies: z.array(z.string()).max(5).optional(),
  count: z.number().int().optional(),
  // confirm: the claim, and the part's text without it.
  document: z.enum(["RESUME", "COVER_LETTER"]).optional(),
  unitId: z.string().optional(),
  quote: z.string().optional(),
  safeText: z.string().optional(),
  // form: its options, and the company when the question is about it.
  options: z.array(z.string()).max(300).optional(),
  required: z.boolean().optional(),
  company: z.string().optional(),
});
export type QuestionData = z.infer<typeof questionDataSchema>;

/** What Question.contentEnc holds. */
export const questionContentSchema = z.object({ text: z.string().max(1000), why: z.string().max(500), data: questionDataSchema, answer: z.string().max(4000) });

/** A question as screens show it. */
export type QuestionView = { id: string; key: string; kind: QuestionKind; applicationId: string | null; text: string; why: string; data: QuestionData };

/** The fact a skill's answer becomes, with its limit in words fact-limits reads. */
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- TODO(F4)
export function skillFactText(skill: string, level: "job" | "personal" | "poc" | "none", detail: string): string {
  return "";
}

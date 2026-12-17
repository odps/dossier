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
  /** Missing when nothing would be left of the part: the user edits it themselves. */
  safeText: z.string().optional(),
  /** Of the part's text when it was asked (textHash), so a "no" never writes over a later edit. */
  textHash: z.string().optional(),
  /** The part as the review would write it, for a claim it would add: a yes puts it in, if the part is as it was. */
  proposed: z.string().optional(),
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

/** Where each answer says a skill was used, in words fact-limits.ts reads as the limit it is. */
const USED = {
  job: (skill: string) => `${skill}: used in a job.`,
  personal: (skill: string) => `${skill}: used in a personal project, not in a job.`,
  poc: (skill: string) => `${skill}: only in a proof of concept, not in a job.`,
  none: (skill: string) => `No experience with ${skill}.`,
} as const;

/** The longest a fact may be (src/lib/fact-actions.ts). */
export const MAX_FACT = 1000;

/** The fact a skill's answer becomes, with its limit in words fact-limits reads. */
export function skillFactText(skill: string, level: "job" | "personal" | "poc" | "none", detail: string): string {
  const said = detail.trim().replace(/\s+/g, " ");
  const text = [USED[level](skill.trim()), said && !/[.!?…]$/.test(said) ? `${said}.` : said].filter(Boolean).join(" ");
  return text.slice(0, MAX_FACT).trim();
}

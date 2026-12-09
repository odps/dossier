import "server-only";

import { z } from "zod";

import { getAiProvider } from "@/lib/ai";
import { loadTaskOptions } from "@/lib/ai/task-options";
import { answerQuestion } from "@/lib/ai/tasks";
import { extractedOf, type Extracted } from "@/lib/application-data";
import { profileOfApplication } from "@/lib/frozen-copy";
import { defineJob } from "@/lib/jobs/runner";
import { prisma } from "@/lib/prisma";
import { loadFactTexts, loadProfile } from "@/lib/profile-data";

// (Xperia fork) "Draft answers with AI" in the /fill window: the free-text
// questions of an application form, each answered by the existing Ask task
// (answer-question) from the profile, the posting and the facts for the
// application, never the notes. The drafts come back to the window for the
// user to read and change; nothing is saved unless the user saves it to the
// application. A question the profile can't answer comes back empty, with
// what's missing, rather than made up.

export const FORM_ANSWERS_JOB = "form-answers";
/** The most questions one request drafts, and how long each may be. */
export const MAX_DRAFT_QUESTIONS = 10;
const MAX_ANSWER = 4000;
const NEED_INFO = /^\s*NEED_INFO\b:?\s*/i;

const questionSchema = z.object({
  id: z.string().min(1).max(20),
  label: z.string().trim().min(1).max(500),
  /** The field's help text on the page. */
  description: z.string().trim().max(500),
  maxLength: z.number().int().min(1).max(MAX_ANSWER).nullable(),
});
type DraftQuestion = z.infer<typeof questionSchema>;

const draftSchema = z.object({
  id: z.string(),
  /** The answer to put in the field; "" when the profile doesn't say enough. */
  text: z.string(),
  /** What the user would have to add for an answer, when there's none. */
  missing: z.string(),
});
export type DraftAnswer = z.infer<typeof draftSchema>;

/** What the Ask task is asked: an answer to paste into the form, or NEED_INFO. */
function draftPrompt(question: DraftQuestion): string {
  const limit = question.maxLength ?? 1200;
  return [
    `This is a question on the application form for this job: «${question.label}»`,
    question.description && `The form explains: «${question.description}»`,
    `Write the answer I would type into the form: in the first person, ready to paste, without a greeting or a sign-off, at most ${limit} characters.`,
    "Use only what my profile, the posting and what I told you for this application show. If they don't show enough to answer it truthfully, reply with only NEED_INFO: followed by what I should add to my profile.",
  ]
    .filter(Boolean)
    .join("\n");
}

/** The Ask task's reply as a draft: the answer, or what's missing for one. */
function readDraft(id: string, reply: string, maxLength: number | null): DraftAnswer {
  if (NEED_INFO.test(reply)) return { id, text: "", missing: reply.replace(NEED_INFO, "").trim().slice(0, 500) };
  const text = reply.trim();
  return { id, text: text.slice(0, maxLength ?? MAX_ANSWER), missing: "" };
}

/** The language a page's lang attribute names, in English ("es-ES" → "Spanish"), or null. */
function pageLanguage(lang: string): string | null {
  const code = lang.trim().split(/[-_]/)[0];
  if (!/^[a-z]{2,3}$/i.test(code)) return null;
  try {
    return new Intl.DisplayNames(["en"], { type: "language", fallback: "none" }).of(code.toLowerCase()) ?? null;
  } catch {
    return null;
  }
}

const NO_POSTING: Extracted = { title: null, company: null, role: null, location: null, mode: null, salary: null, deadline: null, requirements: [], asksForReferences: false, language: null };

export const formAnswersJob = defineJob({
  type: FORM_ANSWERS_JOB,
  input: z.object({
    applicationId: z.string().nullable(),
    profileId: z.string().nullable(),
    /** The page's lang attribute: the answers are written in the form's language. */
    lang: z.string().max(35),
    questions: z.array(questionSchema).min(1).max(MAX_DRAFT_QUESTIONS),
  }),
  result: z.object({ answers: z.array(draftSchema) }),
  async run({ applicationId, profileId, lang, questions }, { step, signal }) {
    await step("Reading your profile");
    const application = applicationId ? await prisma.application.findUnique({ where: { id: applicationId } }) : null;
    const [provider, options, profile, facts] = await Promise.all([
      getAiProvider(),
      loadTaskOptions(),
      application ? profileOfApplication(application.frozen, application.profileId) : loadProfile(profileId),
      application ? loadFactTexts(application.id) : Promise.resolve([]),
    ]);
    const language = pageLanguage(lang) ?? (application?.language || options.language);

    const answers: DraftAnswer[] = [];
    for (const [index, question] of questions.entries()) {
      await step(`Drafting answer ${index + 1} of ${questions.length}`);
      const { data } = await answerQuestion(
        provider,
        {
          question: draftPrompt(question),
          history: [],
          profile,
          extracted: application ? extractedOf(application) : NO_POSTING,
          facts,
          posting: application?.postingText ?? "",
        },
        { ...options, language, signal },
      );
      answers.push(readDraft(question.id, data, question.maxLength));
    }
    return { answers };
  },
});

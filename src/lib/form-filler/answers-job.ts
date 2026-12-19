import "server-only";

import { z } from "zod";

import { getAiProvider } from "@/lib/ai";
import { loadTaskOptions } from "@/lib/ai/task-options";
import { answerForm } from "@/lib/ai/tasks";
import { extractedOf, type Extracted } from "@/lib/application-data";
import { profileOfApplication } from "@/lib/frozen-copy";
import { defineJob } from "@/lib/jobs/runner";
import { makeAnswers } from "@/lib/preparation/answers";
import { storedFields } from "@/lib/preparation/job";
import { restage } from "@/lib/preparation/store";
import { prisma } from "@/lib/prisma";
import { loadFactTexts, loadProfile } from "@/lib/profile-data";

import { answerRef, sameRef } from "./prepared";

// (Xperia fork) "Draft answers with AI" in the /fill window: the questions of
// an application form, answered together by answer-form from the profile, the
// posting and the facts for the application, never the notes. The drafts come
// back to the window for the user to read and change. With `keep`, the form's
// own fields are kept with the application, and every answer Dossier has for
// them, so the next time they're there already; then the answers the user
// remembered aren't in the result, which is kept unencrypted for a while (the
// window reads them from the preparation, encrypted). A question the profile
// can't answer comes back empty, with what's missing, rather than made up.

export const FORM_ANSWERS_JOB = "form-answers";
/** The most questions one request drafts, and how long each may be. */
export const MAX_DRAFT_QUESTIONS = 10;
const MAX_ANSWER = 4000;

const questionSchema = z.object({
  id: z.string().min(1).max(20),
  label: z.string().trim().min(1).max(500),
  /** The field's help text on the page. */
  description: z.string().trim().max(500),
  options: z.array(z.string().max(200)).max(300).default([]),
  maxLength: z.number().int().min(1).max(MAX_ANSWER).nullable(),
});

const draftSchema = z.object({
  id: z.string(),
  /** The answer to put in the field; "" when the profile doesn't say enough. */
  text: z.string(),
  /** What the user would have to add for an answer, when there's none. */
  missing: z.string(),
});
export type DraftAnswer = z.infer<typeof draftSchema>;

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
    /** Answer the whole form, from the fields kept with the application, and keep the answers with it. */
    keep: z.boolean().default(false),
  }),
  result: z.object({ answers: z.array(draftSchema) }),
  async run({ applicationId, profileId, lang, questions, keep }, { step, signal }) {
    await step("Reading your profile");
    const application = applicationId ? await prisma.application.findUnique({ where: { id: applicationId } }) : null;
    const language = pageLanguage(lang);
    if (keep && application) {
      const row = await prisma.preparation.findUnique({ where: { applicationId: application.id }, select: { formFields: true } });
      const fields = storedFields(row?.formFields ?? null);
      await step("Drafting the answers");
      let made: Awaited<ReturnType<typeof makeAnswers>>;
      try {
        // What's missing is asked on the page, where the user is now, not in the queue.
        made = await makeAnswers(application.id, fields, { lang, language, asks: false, signal });
      } finally {
        // Its fields were kept before this job: failed or not, it says where it stands, never "next in line" for no job.
        await restage(application.id);
      }
      const asked = new Set(questions.map((question) => question.id));
      return {
        answers: fields.flatMap((field) => {
          if (!asked.has(field.id)) return [];
          const answer = made.find((entry) => sameRef(entry.ref, answerRef(field)));
          // What the user remembered stays encrypted with the preparation, where the window gets it.
          return answer && answer.by !== "saved" ? [{ id: field.id, text: answer.value, missing: answer.missing }] : [];
        }),
      };
    }

    const [provider, options, profile, facts] = await Promise.all([
      getAiProvider(),
      loadTaskOptions(),
      application ? profileOfApplication(application.frozen, application.profileId) : loadProfile(profileId),
      application ? loadFactTexts(application.id) : Promise.resolve([]),
    ]);
    await step(`Drafting ${questions.length} answer${questions.length === 1 ? "" : "s"}`);
    const { data } = await answerForm(
      provider,
      { profile, extracted: application ? extractedOf(application) : NO_POSTING, facts, posting: application?.postingText ?? "", questions },
      { ...options, language: language ?? (application?.language || options.language), signal },
    );
    return { answers: data.map(({ id, value, missing }) => ({ id, text: value, missing })) };
  },
});

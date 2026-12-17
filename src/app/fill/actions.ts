"use server";

import { z } from "zod";

import { action, ActionError } from "@/lib/action";
import { formAnswersJob, FORM_ANSWERS_JOB, MAX_DRAFT_QUESTIONS } from "@/lib/form-filler/answers-job";
import { loadFillContext } from "@/lib/form-filler/context";
import { fillNote, HOST } from "@/lib/form-filler/note";
import { startJob } from "@/lib/jobs/runner";
import { prisma } from "@/lib/prisma";

// (Xperia fork) The /fill window's actions. Like every action, they check
// the session and only answer Dossier's own pages (Next.js refuses Server
// Actions from other origins), so the career site never calls them: it only
// gets what the window posts to it after the user clicks Fill.

const id = z.string().min(1).max(64);

/** The applications, the one the page is for and the answers; see loadFillContext. */
export const loadFill = action(
  z.object({
    key: z.string().max(100).nullable(),
    /** The page's origin, as the browser gave it with its message; never what the page says. */
    origin: z.string().max(300).nullable(),
    page: z.object({ url: z.string().max(4000), title: z.string().max(500) }).nullable(),
    applicationId: id.nullable().optional(),
    profileId: id.nullable(),
  }),
  async (input) => loadFillContext(input),
);

/** AI drafts in an hour, at most: each is up to ten questions, so up to 120 requests. */
const DRAFTS_PER_HOUR = 12;
const HOUR_MS = 60 * 60 * 1000;

/** Starts drafting answers to the form's questions with AI; returns the job to follow. */
export const draftFormAnswers = action(
  z.object({
    applicationId: id.nullable(),
    profileId: id.nullable(),
    lang: z.string().max(35),
    questions: z
      .array(z.object({ id: z.string().min(1).max(20), label: z.string().trim().min(1).max(500), description: z.string().trim().max(500), maxLength: z.number().int().min(1).max(4000).nullable() }))
      .min(1, "There are no questions to draft.")
      .max(MAX_DRAFT_QUESTIONS, `Draft at most ${MAX_DRAFT_QUESTIONS} answers at a time.`),
  }),
  async (input) => {
    const recent = await prisma.job.count({ where: { key: FORM_ANSWERS_JOB, createdAt: { gte: new Date(Date.now() - HOUR_MS) } } });
    if (recent >= DRAFTS_PER_HOUR) throw new ActionError("That's a lot of drafts for one hour. Try again later, or write these answers yourself.");
    if (input.applicationId && !(await prisma.application.count({ where: { id: input.applicationId } }))) throw new ActionError("That application no longer exists.");
    const jobId = await startJob(formAnswersJob, input, { key: FORM_ANSWERS_JOB, applicationId: input.applicationId ?? undefined });
    return { jobId };
  },
);

/**
 * Takes the one automatic fill an application validated in the queue has,
 * before anything is sent to the page; false when it was taken already.
 * TODO(F6): until then none is ever given.
 */
export const claimAutoFill = action(z.object({ applicationId: id }), async (): Promise<{ claimed: boolean }> => ({ claimed: false }));

/** "Remember these answers": for the next form that asks the same, of this company or of any. */
export const keepFormAnswers = action(
  z.object({
    applicationId: id,
    scope: z.enum(["company", "all"]),
    answers: z.array(z.object({ question: z.string().trim().min(1).max(500), options: z.array(z.string().max(200)).max(300), answer: z.string().trim().min(1).max(4000) })).max(40),
  }),
  async (): Promise<null> => {
    // TODO(F6): rememberAnswer() for each.
    throw new ActionError("Remembering answers isn't available yet.");
  },
);

/** Notes on the application that the form was filled, and the answers when the user asks to keep them. */
export const noteFormFilled = action(
  z.object({
    applicationId: id,
    host: z.string().regex(HOST),
    filled: z.number().int().min(0).max(1000),
    review: z.number().int().min(0).max(1000),
    attached: z.array(z.enum(["resume", "letter"])).max(2),
    answers: z.array(z.object({ question: z.string().trim().min(1).max(500), answer: z.string().trim().min(1).max(4000) })).max(40),
  }),
  async ({ applicationId, ...note }, { toast }) => {
    if (!(await prisma.application.count({ where: { id: applicationId } }))) throw new ActionError("That application no longer exists.");
    await prisma.note.create({ data: { applicationId, body: fillNote(note) } });
    toast(note.answers.length > 0 ? "Noted on the application, with the answers." : "Noted on the application.");
    return null;
  },
);

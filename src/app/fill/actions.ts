"use server";

import { z } from "zod";

import { action, ActionError } from "@/lib/action";
import { automaticAiBudget } from "@/lib/ai/budget";
import { formAnswersJob, FORM_ANSWERS_JOB, MAX_DRAFT_QUESTIONS } from "@/lib/form-filler/answers-job";
import { APPROVAL_MS } from "@/lib/form-filler/auto";
import { isApplicationsForm, loadFillContext } from "@/lib/form-filler/context";
import { fillNote, HOST } from "@/lib/form-filler/note";
import { readPageMessage } from "@/lib/form-filler/window";
import { startJob } from "@/lib/jobs/runner";
import { keepFormFields } from "@/lib/preparation/job";
import { approvalOf, UNSENT, VALIDATED_DOCUMENTS } from "@/lib/preparation/store";
import { prisma } from "@/lib/prisma";
import { rememberAnswer } from "@/lib/questions/store";
import { loadSettings } from "@/lib/settings-data";

// (Xperia fork) The /fill window's actions. Like every action, they check
// the session and only answer Dossier's own pages (Next.js refuses Server
// Actions from other origins), so the career site never calls them: it only
// gets what the window posts to it: after the user clicks Fill, or once for
// an application they validated in the queue (auto.ts). None of them submits
// a form or marks an application as sent.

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

/** AI drafts in an hour, at most. */
const DRAFTS_PER_HOUR = 12;
const HOUR_MS = 60 * 60 * 1000;

/**
 * Starts drafting answers to the form's questions with AI; returns the job to
 * follow. With `form`, the page's own message, an unsent application keeps
 * its fields and answers for the next time (`kept`), but only from its own
 * form's site, or when the user chose it in the window: any page can match
 * an application by its title. `auto` is the window's own first try, which
 * the month's AI budget holds back: then there's no job.
 */
export const draftFormAnswers = action(
  z.object({
    applicationId: id.nullable(),
    profileId: id.nullable(),
    lang: z.string().max(35),
    questions: z
      .array(
        z.object({
          id: z.string().min(1).max(20),
          label: z.string().trim().min(1).max(500),
          description: z.string().trim().max(500),
          options: z.array(z.string().max(200)).max(300).default([]),
          maxLength: z.number().int().min(1).max(4000).nullable(),
        }),
      )
      .min(1, "There are no questions to draft.")
      .max(MAX_DRAFT_QUESTIONS, `Draft at most ${MAX_DRAFT_QUESTIONS} answers at a time.`),
    /** Checked like every message of the page's (readPageMessage). */
    form: z.unknown().optional(),
    /** The page's origin, as the browser gave it with its message; never what the page says. */
    origin: z.string().max(300).nullable().default(null),
    /** Whether the user chose the application in the window, rather than the page's address or title. */
    chosen: z.boolean().default(false),
    auto: z.boolean().default(false),
  }),
  async ({ form, origin, chosen, auto, ...input }): Promise<{ jobId: string | null; kept: boolean }> => {
    const recent = await prisma.job.count({ where: { key: FORM_ANSWERS_JOB, createdAt: { gte: new Date(Date.now() - HOUR_MS) } } });
    if (recent >= DRAFTS_PER_HOUR) {
      if (auto) return { jobId: null, kept: false };
      throw new ActionError("That's a lot of drafts for one hour. Try again later, or write these answers yourself.");
    }
    if (auto && !(await automaticAiBudget("prepare")).ok) return { jobId: null, kept: false };
    if (input.applicationId && !(await prisma.application.count({ where: { id: input.applicationId } }))) throw new ActionError("That application no longer exists.");
    const message = form === undefined ? null : readPageMessage(form);
    const keep =
      message?.type === "form" &&
      input.applicationId !== null &&
      (await prisma.application.count({ where: { id: input.applicationId, ...UNSENT } })) > 0 &&
      (chosen || (await isApplicationsForm(input.applicationId, origin, message.page.url)))
        ? await keepFormFields(input.applicationId, message.fields)
        : false;
    const jobId = await startJob(formAnswersJob, { ...input, keep }, { key: FORM_ANSWERS_JOB, applicationId: input.applicationId ?? undefined });
    return { jobId, kept: keep };
  },
);

/**
 * Takes the one automatic fill an application validated in the queue has,
 * before anything is sent to the page; false when it was taken already, or
 * what was validated has changed or is older than a day.
 */
export const claimAutoFill = action(z.object({ applicationId: id }), async ({ applicationId }): Promise<{ claimed: boolean }> => {
  const [settings, row] = await Promise.all([
    loadSettings(),
    prisma.preparation.findUnique({ where: { applicationId }, select: { approvedAt: true, application: { select: { documents: VALIDATED_DOCUMENTS } } } }),
  ]);
  const approvedAt = row && approvalOf(row.approvedAt, row.application.documents);
  if (settings.formAutoFill !== "approved" || !approvedAt) return { claimed: false };
  const now = new Date();
  // One write, so of two windows only one gets it.
  const { count } = await prisma.preparation.updateMany({
    where: { applicationId, filledAt: null, approvedAt: { equals: approvedAt, gte: new Date(now.getTime() - APPROVAL_MS) }, application: UNSENT },
    data: { filledAt: now },
  });
  return { claimed: count === 1 };
});

/** "Remember these answers": for the next form that asks the same, of this company or of any. */
export const keepFormAnswers = action(
  z.object({
    applicationId: id,
    scope: z.enum(["company", "all"]),
    answers: z.array(z.object({ question: z.string().trim().min(1).max(500), options: z.array(z.string().max(200)).max(300), answer: z.string().trim().min(1).max(4000) })).max(40),
  }),
  async ({ applicationId, scope, answers }, { toast }): Promise<null> => {
    const application = await prisma.application.findUnique({ where: { id: applicationId }, select: { company: true } });
    if (!application) throw new ActionError("That application no longer exists.");
    const company = application.company.trim();
    if (scope === "company" && !company) throw new ActionError("This application doesn't say which company it's for: remember them for every company instead.");
    for (const { question, options, answer } of answers) await rememberAnswer({ label: question, options, company: scope === "company" ? company : null, answer });
    toast(`Remembered ${answers.length} answer${answers.length === 1 ? "" : "s"}.`);
    return null;
  },
);

/**
 * The form was filled: kept with its preparation, so it isn't filled again by
 * itself, and, unless the user doesn't want it, noted on the application,
 * with the answers when they ask to keep them.
 */
export const noteFormFilled = action(
  z.object({
    applicationId: id,
    host: z.string().regex(HOST),
    filled: z.number().int().min(0).max(1000),
    review: z.number().int().min(0).max(1000),
    attached: z.array(z.enum(["resume", "letter"])).max(2),
    answers: z.array(z.object({ question: z.string().trim().min(1).max(500), answer: z.string().trim().min(1).max(4000) })).max(40),
    note: z.boolean().default(true),
  }),
  async ({ applicationId, note: noted, ...note }, { toast }) => {
    if (!(await prisma.application.count({ where: { id: applicationId } }))) throw new ActionError("That application no longer exists.");
    if (note.filled > 0) await prisma.preparation.updateMany({ where: { applicationId, filledAt: null }, data: { filledAt: new Date() } });
    if (!noted) return null;
    await prisma.note.create({ data: { applicationId, body: fillNote(note) } });
    toast(note.answers.length > 0 ? "Noted on the application, with the answers." : "Noted on the application.");
    return null;
  },
);

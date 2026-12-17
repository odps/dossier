import "server-only";

import { createHash } from "node:crypto";

import { z } from "zod";

import { Prisma } from "@/generated/prisma/client";
import { JobStatus } from "@/generated/prisma/enums";
import { automaticAiBudget } from "@/lib/ai/budget";
import { AiError } from "@/lib/ai/errors";
import { formSourceOf, readForm } from "@/lib/form-filler/form-source";
import type { ScannedField } from "@/lib/form-filler/types";
import { atsFormUrl, parseAtsRef } from "@/lib/job-search/ats";
import { checkOpen, saveOpenCheck } from "@/lib/job-search/open-check";
import { defineJob, findUnfinishedJobs, startJob, type JobContext, type JobDefinition } from "@/lib/jobs/runner";
import { logServerError } from "@/lib/log";
import { emit } from "@/lib/notifications/notify";
import { prisma } from "@/lib/prisma";
import { countOpenQuestions } from "@/lib/questions/store";
import { loadSettings } from "@/lib/settings-data";

import { makeAnswers } from "./answers";
import { fitOf, postingOf, WITH_POSTING, type ApplicationPosting } from "./posting";
import { reviewDocuments } from "./review";
import { restage, settle, UNSENT } from "./store";
import { PREPARATION_STAGES, type PreparationStage } from "./types";

// (Xperia fork) Makes a written application ready to validate: is it still
// open, the review of its documents, the form's questions and their answers.
// It never sends anything, and never changes the application's status.

/** The key of an application's job, so a second click finds the one under way. */
export const prepareApplicationKey = (applicationId: string) => `ready:${applicationId}`;
const TYPE = "prepare-application";

/** A posting checked this recently isn't asked for again. */
const CHECKED_MS = 6 * 60 * 60 * 1000;

/** Why one waits, kept with it: the queue says it, and resumeWaitingPreparations() looks for it. */
const OVER_BUDGET = "Waiting: this month's AI budget for automatic work is used up for now. Prepare it yourself whenever you like.";
const CLOSED = "The employer no longer lists this posting, so Dossier didn't prepare it.";
const INTERRUPTED = "Dossier restarted before this was ready. Prepare it again.";

/** What an application's preparation tells the user when a step failed: what didn't work, never what it was about. */
const failed = (what: string, error: unknown) => `${what} ${error instanceof AiError ? error.message : "Try again."}`;

async function stillOpen(posting: ApplicationPosting, signal: AbortSignal): Promise<boolean> {
  const { found, stored } = posting;
  if (!found) return true;
  if (found.openCheckedAt && Date.now() - found.openCheckedAt.getTime() < CHECKED_MS && found.openState) return found.openState !== "closed";
  const check = await checkOpen(found, { signal });
  if (stored) await saveOpenCheck(found, check);
  return check.state !== "closed";
}

const formHash = (fields: readonly ScannedField[]) => createHash("sha256").update(JSON.stringify(fields)).digest("hex");

/** The form's fields: read now where its system publishes them, else the ones its page gave the last time it was open. */
async function formOf(applicationId: string, posting: ApplicationPosting, postingUrl: string, signal: AbortSignal): Promise<{ fields: ScannedField[]; closed: boolean }> {
  const source = formSourceOf({ postingUrl, atsRef: posting.atsRef });
  const form = await readForm(source, { signal });
  if (form.state === "ok") {
    await prisma.preparation.update({
      where: { applicationId },
      data: { formSource: source.source, formUrl: form.url, formHash: formHash(form.fields), formFields: form.fields as unknown as Prisma.InputJsonValue },
    });
    return { fields: form.fields, closed: false };
  }
  const before = await prisma.preparation.findUniqueOrThrow({ where: { applicationId }, select: { formFields: true } });
  const ref = parseAtsRef(posting.atsRef);
  await prisma.preparation.update({ where: { applicationId }, data: { formSource: "BROWSER", formUrl: ref ? atsFormUrl(ref) : "" } });
  return { fields: storedFields(before.formFields), closed: form.state === "closed" };
}

/** Preparation.formFields, which only Dossier writes. */
export const storedFields = (value: Prisma.JsonValue | null): ScannedField[] => (Array.isArray(value) ? (value as unknown as ScannedField[]) : []);

/** Keeps the fields of a form only its page gives, as it was just read there; one its system publishes stays as it is. */
export async function keepFormFields(applicationId: string, fields: readonly ScannedField[]): Promise<boolean> {
  const data = { formSource: "BROWSER", formHash: formHash(fields), formFields: fields as unknown as Prisma.InputJsonValue };
  const row = await prisma.preparation.upsert({ where: { applicationId }, create: { applicationId }, update: {}, select: { formSource: true } });
  if (row.formSource !== "" && row.formSource !== "BROWSER") return false;
  await prisma.preparation.update({ where: { applicationId }, data });
  return true;
}

// The batch's applications, for one notice when the last of them is done. In
// memory: a restart loses a notice, not an application.
const batch = ((globalThis as unknown as { preparedBatch?: Set<string> }).preparedBatch ??= new Set());

async function announce(applicationId: string, stage: PreparationStage, jobId: string): Promise<void> {
  if (stage === "ready" || stage === "needs-you") batch.add(applicationId);
  if (await prisma.job.count({ where: { type: TYPE, id: { not: jobId }, status: { in: [JobStatus.QUEUED, JobStatus.RUNNING] } } })) return;
  const ids = [...batch];
  batch.clear();
  if (ids.length === 0) return;
  const rows = await prisma.application.findMany({ where: { id: { in: ids }, ...UNSENT }, select: { id: true, title: true, role: true, company: true, preparation: { select: { odds: true } } } });
  if (rows.length === 0) return;
  await emit("queue.ready", {
    applications: rows.map((row) => ({ id: row.id, title: row.role.trim() || row.title, company: row.company, odds: row.preparation?.odds ?? null })),
    questions: await countOpenQuestions(),
  });
}

async function prepare(applicationId: string, auto: boolean, review: boolean, { id, step, signal }: JobContext): Promise<PreparationStage> {
  const application = await prisma.application.findFirst({ where: { id: applicationId, ...UNSENT }, select: WITH_POSTING });
  // Sent, closed or deleted meanwhile: it's the user's, and stays as it is.
  if (!application) return restage(applicationId);
  if (auto && !(await automaticAiBudget("prepare")).ok) return hold(applicationId);

  const odds = (await fitOf(application)).odds;
  await prisma.preparation.upsert({ where: { applicationId }, create: { applicationId, stage: "preparing", odds }, update: { stage: "preparing", odds, error: null } });
  const problems: string[] = [];
  /** A step's failure costs only that step; being stopped ends it all. */
  const attempt = async (what: string, work: () => Promise<void>) => {
    try {
      await work();
    } catch (error) {
      if (signal.aborted) throw error;
      if (!(error instanceof AiError)) logServerError(`job ${id}`, error);
      problems.push(failed(what, error));
    }
  };

  try {
    const posting = await postingOf(application);
    let open = true;
    await step("Checking it's still open");
    // Not being able to tell is no problem of the application's.
    await stillOpen(posting, signal).then(
      (state) => void (open = state),
      (error: unknown) => {
        if (signal.aborted) throw error;
        logServerError(`job ${id}`, error);
      },
    );
    if (!open && auto) {
      await prisma.preparation.update({ where: { applicationId }, data: { stage: "failed", error: CLOSED } });
      return "failed";
    }

    await step("Reviewing the documents");
    await attempt("The review of your documents didn't work.", async () => void (await reviewDocuments(applicationId, { signal, force: review })));

    await step("Reading the form");
    let fields: ScannedField[] = [];
    await attempt("The form couldn't be read.", async () => {
      const form = await formOf(applicationId, posting, application.postingUrl, signal);
      fields = form.fields;
      if (form.closed) problems.push("Its form isn't there any more: the posting may have closed.");
    });

    if (fields.length > 0) {
      await step("Answering the form");
      await attempt("Some answers couldn't be drafted.", async () => void (await makeAnswers(applicationId, fields, { asks: true, signal })));
    }

    const made = await prisma.preparation.findUniqueOrThrow({ where: { applicationId }, select: { reviewEnc: true, answersEnc: true } });
    const nothing = problems.length > 0 && !made.reviewEnc && !made.answersEnc;
    const stage = nothing ? "failed" : await settle(applicationId);
    await prisma.preparation.update({ where: { applicationId }, data: { ...(nothing ? { stage } : {}), error: problems.join(" ") || null } });
    return stage;
  } catch (error) {
    // Stopped, or something unexpected: what was made stays, and it can be prepared again.
    await prisma.preparation.updateMany({ where: { applicationId }, data: { stage: "failed", error: signal.aborted ? "Stopped before it was ready. Prepare it again." : "Something went wrong while preparing it. Try again." } });
    throw error;
  }
}

/** Left waiting for next month's budget, or for the user; one that was ready already stays so. */
async function hold(applicationId: string): Promise<PreparationStage> {
  await prisma.preparation.upsert({ where: { applicationId }, create: { applicationId, error: OVER_BUDGET }, update: {} });
  const stage = await restage(applicationId);
  if (stage === "queued" || stage === "preparing") await prisma.preparation.update({ where: { applicationId }, data: { stage: "queued", error: OVER_BUDGET } });
  return stage === "preparing" ? "queued" : stage;
}

export const prepareApplicationJob: JobDefinition<{ applicationId: string; auto: boolean; review?: boolean }, { applicationId: string; stage: PreparationStage }> = defineJob({
  type: TYPE,
  input: z.object({
    applicationId: z.string().min(1),
    /** Started by Dossier, not by the user: the month's budget holds it back. */
    auto: z.boolean(),
    /** "Review it again": the documents are reviewed even when they haven't changed, as the facts behind them may have. */
    review: z.boolean().optional(),
  }),
  result: z.object({ applicationId: z.string(), stage: z.enum(PREPARATION_STAGES) }),
  run: async ({ applicationId, auto, review = false }, context) => {
    let stage: PreparationStage = "failed";
    try {
      stage = await prepare(applicationId, auto, review, context);
      return { applicationId, stage };
    } finally {
      // A notice that can't be made never costs the work; one that failed may still be the batch's last.
      await announce(applicationId, stage, context.id).catch((error: unknown) => logServerError(`job ${context.id}`, error));
    }
  },
});

/** Starts it unless one is under way; with auto, only when Settings say so and the budget has room. `review` reviews the documents again even unchanged. Gives the job, or null when none started. */
export async function startPreparing(applicationId: string, options: { auto: boolean; review?: boolean }): Promise<string | null> {
  if (options.auto && (await loadSettings()).prepareApplications !== "auto") return null;
  if (!(await prisma.application.count({ where: { id: applicationId, ...UNSENT } }))) return null;
  const [unfinished] = await findUnfinishedJobs(prepareApplicationKey(applicationId));
  if (unfinished) return unfinished.id;
  if (options.auto && !(await automaticAiBudget("prepare")).ok) {
    await hold(applicationId);
    return null;
  }
  const waiting = { stage: "queued", error: null, snoozedUntil: null };
  await prisma.preparation.upsert({ where: { applicationId }, create: { applicationId, ...waiting }, update: waiting });
  return startJob(prepareApplicationJob, { applicationId, auto: options.auto, ...(options.review ? { review: true } : {}) }, { key: prepareApplicationKey(applicationId), applicationId });
}

/** startPreparing() after another job wrote the documents: its own failure never costs that job. */
export async function startPreparingAfter(applicationId: string): Promise<string | null> {
  try {
    return await startPreparing(applicationId, { auto: true });
  } catch (error) {
    logServerError("preparing an application", error);
    return null;
  }
}

/** Puts back the ones a restart left half-done; gives how many. Not started again by itself: one that brought Dossier down would do it again. */
export async function resetInterruptedPreparations(): Promise<number> {
  const { count } = await prisma.preparation.updateMany({
    where: { OR: [{ stage: "preparing" }, { stage: "queued", error: null }] },
    data: { stage: "failed", error: INTERRUPTED },
  });
  return count;
}

/** Starts the ones the budget held back, now that there may be room; gives how many. */
export async function resumeWaitingPreparations(): Promise<number> {
  const waiting = await prisma.preparation.findMany({ where: { stage: "queued", error: OVER_BUDGET, application: UNSENT }, orderBy: { createdAt: "asc" }, select: { applicationId: true } });
  let started = 0;
  for (const { applicationId } of waiting) {
    if (!(await startPreparingAfter(applicationId))) break;
    started++;
  }
  return started;
}

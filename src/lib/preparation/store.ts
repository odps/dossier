import "server-only";

import { z } from "zod";

import { Prisma } from "@/generated/prisma/client";
import { ApplicationStatus, DocumentKind } from "@/generated/prisma/enums";
import { sameRef } from "@/lib/form-filler/prepared";
import { prisma } from "@/lib/prisma";
import { openQuestions } from "@/lib/questions/store";
import { decryptSecret, encryptSecret, PREPARATION } from "@/lib/secrets";

import { PREPARATION_STAGES, preparedAnswerSchema, reviewSchema, type PreparationStage, type PreparedAnswer, type Review } from "./types";

// (Xperia fork) Applications made ready, in the database. The review and the
// answers are encrypted (PREPARATION in src/lib/secrets.ts); one that can't
// be read counts as missing, so it's made again.

const answersSchema = z.array(preparedAnswerSchema);

function unsealed<T>(schema: z.ZodType<T>, stored: string | null): T | null {
  if (!stored) return null;
  try {
    const parsed = schema.safeParse(JSON.parse(decryptSecret(PREPARATION, stored)));
    return parsed.success ? parsed.data : null;
  } catch {
    // SecretUnreadable (DOSSIER_SECRET changed) or damaged.
    return null;
  }
}

const sealed = (value: unknown) => encryptSecret(PREPARATION, JSON.stringify(value));

export const readAnswers = (stored: string | null): PreparedAnswer[] => unsealed(answersSchema, stored) ?? [];
export const readReview = (stored: string | null): Review | null => unsealed(reviewSchema, stored);

const stageOf = (stage: string): PreparationStage => PREPARATION_STAGES.find((known) => known === stage) ?? "queued";

/** An application that may still be prepared: a draft nobody sent or put away. */
export const UNSENT = { status: ApplicationStatus.DRAFT, sentAt: null, archivedAt: null } satisfies Prisma.ApplicationWhereInput;

/** In "Ready to validate": not sent, and not put off. */
export const inQueue = (now: Date): Prisma.PreparationWhereInput => ({ application: UNSENT, OR: [{ snoozedUntil: null }, { snoozedUntil: { lte: now } }] });

/** The stages "Ready to validate" shows a card for, with its doubts; the others are still on their way. */
const ON_CARDS: PreparationStage[] = ["ready", "needs-you", "failed"];

/**
 * What waits in "Ready to validate", as the page shows it: the applications
 * to look at (those that still need an answer included) and the questions:
 * the shared ones, and the doubts of the applications it has a card for. A
 * doubt of one put off, put away or still being made isn't counted.
 */
export async function queueCounts(now: Date = new Date()): Promise<{ ready: number; questions: number }> {
  const [shown, open] = await Promise.all([prisma.preparation.findMany({ where: { ...inQueue(now), stage: { in: ON_CARDS } }, select: { applicationId: true, stage: true } }), openQuestions()]);
  const cards = new Set(shown.map((row) => row.applicationId));
  return {
    ready: shown.filter((row) => row.stage !== "failed").length,
    questions: open.filter((question) => question.applicationId === null || cards.has(question.applicationId)).length,
  };
}

/** The documents the user validates; an email written since doesn't change them. */
export const VALIDATED_DOCUMENTS = { where: { kind: { in: [DocumentKind.RESUME, DocumentKind.COVER_LETTER] } }, select: { updatedAt: true } } satisfies Prisma.DocumentFindManyArgs;

/** When the user validated it, unless a document changed since: then it's to validate again. */
export function approvalOf(approvedAt: Date | null, documents: readonly { updatedAt: Date }[]): Date | null {
  return approvedAt && documents.every((document) => document.updatedAt <= approvedAt) ? approvedAt : null;
}

/** Whether the user still has to give this answer. */
export const isWaiting = (answer: PreparedAnswer) => answer.required && answer.value === "" && !answer.values?.length;

export async function loadPreparation(applicationId: string): Promise<{
  stage: PreparationStage;
  review: Review | null;
  answers: PreparedAnswer[];
  formUrl: string;
  approvedAt: Date | null;
  filledAt: Date | null;
} | null> {
  const row = await prisma.preparation.findUnique({ where: { applicationId }, include: { application: { select: { documents: VALIDATED_DOCUMENTS } } } });
  if (!row) return null;
  return {
    stage: stageOf(row.stage),
    review: readReview(row.reviewEnc),
    answers: readAnswers(row.answersEnc),
    formUrl: row.formUrl,
    approvedAt: approvalOf(row.approvedAt, row.application.documents),
    filledAt: row.filledAt,
  };
}

/** Changes the stored answers, one change at a time; answers that really changed have to be validated again. */
async function changeAnswers(applicationId: string, change: (stored: PreparedAnswer[]) => readonly PreparedAnswer[], answeredWith?: string): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    // Locked by a write that changes nothing, as it works in PostgreSQL and SQLite alike.
    await tx.$executeRaw`UPDATE "Preparation" SET id = id WHERE "applicationId" = ${applicationId}`;
    const row = await tx.preparation.findUniqueOrThrow({ where: { applicationId }, select: { answersEnc: true } });
    const stored = readAnswers(row.answersEnc);
    const next = answersSchema.parse(change(stored));
    const changed = JSON.stringify(next) !== JSON.stringify(answersSchema.parse(stored));
    if (!changed && answeredWith === undefined) return false;
    await tx.preparation.update({
      where: { applicationId },
      data: {
        ...(changed ? { answersEnc: next.length > 0 ? sealed(next) : null, approvedAt: null, filledAt: null } : {}),
        ...(answeredWith === undefined ? {} : { answeredWith }),
      },
    });
    return changed;
  });
}

/** Keeps the answers made; one the user wrote meanwhile stays theirs. */
export async function saveAnswers(applicationId: string, answers: readonly PreparedAnswer[], answeredWith: string): Promise<void> {
  await prisma.preparation.upsert({ where: { applicationId }, create: { applicationId }, update: {} });
  await changeAnswers(
    applicationId,
    (stored) => {
      const own = stored.filter((answer) => answer.by === "user" && !isEmpty(answer));
      return answers.map((answer) => (answer.by === "user" ? answer : (own.find((entry) => sameRef(entry.ref, answer.ref)) ?? answer)));
    },
    answeredWith,
  );
}

const isEmpty = (answer: PreparedAnswer) => answer.value === "" && !answer.values?.length;

/** The user's own answer to one field of the form; false when it has no such field any more. */
export async function saveOwnAnswer(applicationId: string, ref: PreparedAnswer["ref"], value: string, values?: string[]): Promise<boolean> {
  if (!(await prisma.preparation.count({ where: { applicationId } }))) return false;
  let found = false;
  await changeAnswers(applicationId, (stored) =>
    stored.map((answer) => {
      if (!sameRef(answer.ref, ref)) return answer;
      found = true;
      const { values: before, ...rest } = answer;
      void before;
      return { ...rest, value, ...(values ? { values } : {}), by: "user" as const, review: false };
    }),
  );
  return found;
}

export async function saveReview(applicationId: string, review: Review, reviewedWith: string): Promise<void> {
  const data = { reviewEnc: sealed(reviewSchema.parse(review)), reviewedWith };
  await prisma.preparation.upsert({ where: { applicationId }, create: { applicationId, ...data }, update: data });
}

/**
 * Works out where it stands again: "needs-you" while something required or a
 * doubt waits for the user, else "ready". One being prepared, or with
 * nothing made yet, stays as it is: its job says where it stands at its end.
 */
export async function restage(applicationId: string): Promise<PreparationStage> {
  const row = await prisma.preparation.findUnique({ where: { applicationId }, select: { stage: true, reviewEnc: true, answersEnc: true, formSource: true } });
  if (!row) return "queued";
  const stage = stageOf(row.stage);
  const nothingYet = !row.reviewEnc && !row.answersEnc && !row.formSource;
  if (stage === "preparing" || nothingYet) return stage;
  return settle(applicationId);
}

/** restage() for the job that has just prepared it. */
export async function settle(applicationId: string): Promise<PreparationStage> {
  const [row, doubts] = await Promise.all([
    prisma.preparation.findUniqueOrThrow({ where: { applicationId }, select: { answersEnc: true, readyAt: true } }),
    prisma.question.count({ where: { applicationId, status: "open" } }),
  ]);
  const stage: PreparationStage = doubts > 0 || readAnswers(row.answersEnc).some(isWaiting) ? "needs-you" : "ready";
  await prisma.preparation.update({ where: { applicationId }, data: { stage, readyAt: row.readyAt ?? new Date() } });
  return stage;
}

/** Puts the user's answer to a form's question in every application not sent that waits for it; gives their ids. `values`: the options chosen, for a question that takes several. */
export async function applyFormAnswer(questionKey: string, answer: string, values?: readonly string[]): Promise<string[]> {
  const value = answer.trim();
  if (!value) return [];
  const rows = await prisma.preparation.findMany({ where: { answersEnc: { not: null }, application: UNSENT }, select: { applicationId: true, answersEnc: true } });
  const waits = (entry: PreparedAnswer) => entry.questionKey === questionKey && (isEmpty(entry) || entry.by === "saved");
  const changed: string[] = [];
  for (const row of rows) {
    if (!readAnswers(row.answersEnc).some(waits)) continue;
    const several = values && values.length > 1 ? { values: [...values] } : {};
    const did = await changeAnswers(row.applicationId, (stored) => stored.map((entry) => (waits(entry) ? { ...entry, value, ...several, by: "user" as const, review: false, missing: "" } : entry)));
    if (did) changed.push(row.applicationId);
  }
  return changed;
}

/** How long an application's review, answers and doubts are kept once it's sent or closed. */
const KEPT_DAYS = 90;
/** How long a form's question, and what the user answered to it, is kept since it last changed. */
const FORM_ANSWER_DAYS = 365;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Deletes what's encrypted of applications sent or closed more than 90 days
 * ago; gives how many. Also the forms' questions, the answers the user
 * remembered among them, a year after they last changed.
 */
export async function purgePreparations(now: Date = new Date()): Promise<number> {
  const before = new Date(now.getTime() - KEPT_DAYS * DAY_MS);
  await prisma.question.deleteMany({ where: { kind: "form", applicationId: null, updatedAt: { lt: new Date(now.getTime() - FORM_ANSWER_DAYS * DAY_MS) } } });
  const over: Prisma.ApplicationWhereInput = {
    OR: [
      { sentAt: { lt: before } },
      { archivedAt: { lt: before } },
      // Declined without sending it: closed when it last moved.
      { status: { not: ApplicationStatus.DRAFT }, events: { some: {}, none: { at: { gte: before } } } },
    ],
  };
  const { count } = await prisma.preparation.updateMany({
    where: { application: over, OR: [{ reviewEnc: { not: null } }, { answersEnc: { not: null } }] },
    data: { reviewEnc: null, reviewedWith: "", answersEnc: null, answeredWith: "", formFields: Prisma.DbNull, formHash: "" },
  });
  await prisma.question.updateMany({ where: { application: over, status: "open" }, data: { status: "dismissed" } });
  await prisma.question.updateMany({ where: { application: over, contentEnc: { not: null } }, data: { contentEnc: null } });
  return count;
}

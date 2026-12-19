"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { AgentCandidateStatus, DocumentKind } from "@/generated/prisma/enums";
import { action, ActionError } from "@/lib/action";
import { approveCandidate, dismissCandidate } from "@/lib/agent/draft";
import { normalizeExact } from "@/lib/form-filler/match";
import { sameRef } from "@/lib/form-filler/prepared";
import { cancelJob, findUnfinishedJobs } from "@/lib/jobs/runner";
import { prisma } from "@/lib/prisma";
import { saveProfileSettings } from "@/lib/profiles";
import { resolveQuestion } from "@/lib/questions/resolve";

import { prepareApplicationKey, startPreparing } from "./job";
import { approvalOf, loadPreparation, restage, saveOwnAnswer, UNSENT, VALIDATED_DOCUMENTS } from "./store";
import { preparedAnswerSchema } from "./types";

// (Xperia fork) The queue's actions. None of them sends an application or
// marks one as sent: "Yes, I sent it" is setStatus, on the user's own click.

const id = z.string().min(1).max(64);
const GONE = "That application isn't a draft any more: it was sent, put away or deleted.";
const SNOOZE_MS = 7 * 24 * 60 * 60 * 1000;

/** The queue, its count in the menu and the dashboard's card. */
const refresh = () => revalidatePath("/", "layout");

/** The application, while it's still a draft nobody sent. */
async function unsent(applicationId: string) {
  const application = await prisma.application.findFirst({
    where: { id: applicationId, ...UNSENT },
    select: { awaitingReview: true, agentCandidate: { select: { id: true, status: true } }, preparation: { select: { approvedAt: true } }, documents: VALIDATED_DOCUMENTS },
  });
  if (!application) throw new ActionError(GONE);
  return application;
}

/** The agent's candidate behind a draft it made and nobody approved yet. */
const draftOf = ({ awaitingReview, agentCandidate }: Awaited<ReturnType<typeof unsent>>) => (awaitingReview && agentCandidate?.status === AgentCandidateStatus.DRAFTED ? agentCandidate.id : null);

/** "Prepare to send": makes an application ready, whatever the month's AI budget. `review` ("Review it again") reviews its documents even unchanged. */
export const prepareToSend = action(z.object({ id, review: z.boolean().default(false) }), async ({ id: applicationId, review }, { toast }): Promise<{ jobId: string | null }> => {
  await unsent(applicationId);
  if (!(await prisma.document.count({ where: { applicationId, kind: { in: [DocumentKind.RESUME, DocumentKind.COVER_LETTER] } } }))) {
    throw new ActionError("Write its resume or cover letter first: that's what gets reviewed.");
  }
  const jobId = await startPreparing(applicationId, { auto: false, review });
  refresh();
  toast("Preparing it. You'll find it in Ready to validate.");
  return { jobId };
});

/**
 * Changes one prepared answer; an application already validated has to be
 * validated again. When it's what an open question asks, it answers that
 * question, for every form that waits for it.
 */
export const savePreparedAnswer = action(
  z.object({ id, ref: preparedAnswerSchema.shape.ref, value: preparedAnswerSchema.shape.value, values: preparedAnswerSchema.shape.values }),
  async ({ id: applicationId, ref, value, values }): Promise<null> => {
    await unsent(applicationId);
    const options = ref.options ? ref.options.split("|") : [];
    if (options.length > 0 && (values ?? (value ? [value] : [])).some((choice) => !options.includes(normalizeExact(choice)))) throw new ActionError("Choose one of the form's own options.");
    const answer = (await loadPreparation(applicationId))?.answers.find((entry) => sameRef(entry.ref, ref));
    if (!answer) throw new ActionError("The form changed since: reload the page.");
    const question = answer.questionKey && value ? await prisma.question.findFirst({ where: { key: answer.questionKey, kind: "form", status: "open" }, select: { id: true } }) : null;
    if (question) await resolveQuestion({ id: question.id, level: "text", text: value, factText: null, saveAs: null, addSkill: false });
    await saveOwnAnswer(applicationId, ref, value, values);
    await restage(applicationId);
    refresh();
    return null;
  },
);

/**
 * "Open the form": the user validated it, and it may fill by itself once on
 * its own site (auto.ts). A draft of the agent's is approved with it. Opening
 * it again without changes gives no second automatic fill.
 */
export const approvePreparation = action(z.object({ id }), async ({ id: applicationId }): Promise<null> => {
  const application = await unsent(applicationId);
  const draft = draftOf(application);
  if (draft) await approveCandidate(draft);
  const again = approvalOf(application.preparation?.approvedAt ?? null, application.documents) !== null;
  const approved = { approvedAt: new Date(), snoozedUntil: null, ...(again ? {} : { filledAt: null }) };
  await prisma.preparation.upsert({ where: { applicationId }, create: { applicationId, ...approved }, update: approved });
  refresh();
  return null;
});

/** "Later": out of the queue for a week; `undo` brings it back. */
export const snoozePreparation = action(z.object({ id, undo: z.boolean().default(false) }), async ({ id: applicationId, undo }, { toast }): Promise<null> => {
  const { count } = await prisma.preparation.updateMany({ where: { applicationId, application: UNSENT }, data: { snoozedUntil: undo ? null : new Date(Date.now() + SNOOZE_MS) } });
  if (count === 0) throw new ActionError(GONE);
  refresh();
  toast(undo ? "Back in the queue." : "Out of the way for a week.");
  return null;
});

/** "Not this one": out of the queue. A draft of the job agent's is dismissed, which deletes it; the user's own application stays in Applications. */
export const dropPreparation = action(z.object({ id }), async ({ id: applicationId }, { toast }): Promise<null> => {
  const draft = draftOf(await unsent(applicationId));
  if (draft) {
    // Deleted with what works on it (dismissCandidate stops those jobs first).
    await dismissCandidate(draft);
    toast("Dismissed. The agent won't bring it back.");
  } else {
    // Only its preparation: a resume being rewritten meanwhile is the user's to keep.
    for (const job of await findUnfinishedJobs(prepareApplicationKey(applicationId))) await cancelJob(job.id);
    // Its doubts too, so they're asked again if it's ever prepared again.
    await prisma.$transaction([prisma.preparation.deleteMany({ where: { applicationId } }), prisma.question.deleteMany({ where: { applicationId, status: "open" } })]);
    toast("Out of the queue. It's still in Applications.");
  }
  refresh();
  return null;
});

/** "Which of these jobs count as experience for this profile?" An empty list says none does. */
export const saveRelevantRoles = action(z.object({ profileId: id, roleIds: z.array(id).max(200) }), async ({ profileId, roleIds }, { toast }): Promise<null> => {
  if (!(await prisma.profile.count({ where: { id: profileId } }))) throw new ActionError("That profile no longer exists.");
  await saveProfileSettings(profileId, { relevantRoles: [...new Set(roleIds)] });
  refresh();
  toast(roleIds.length > 0 ? "Saved. New scores count your years from these." : "Saved. New scores count none of these jobs as years of experience.");
  return null;
});

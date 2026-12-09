import "server-only";

import { z } from "zod";

import { DocumentKind } from "@/generated/prisma/enums";
import { getAiProvider } from "@/lib/ai";
import { loadTaskOptions } from "@/lib/ai/task-options";
import { writeMessage } from "@/lib/ai/tasks";
import { extractedOf, unitsSchema } from "@/lib/application-data";
import { emailParts } from "@/lib/application-email";
import { relationshipLabel } from "@/lib/contacts";
import { formatCalendarDate, formatDay } from "@/lib/dates";
import { profileOfApplication } from "@/lib/frozen-copy";
import { CONTACT_KINDS, MESSAGE_KINDS, messageDraftSchema } from "@/lib/message-draft";
import { prisma } from "@/lib/prisma";
import { loadFactTexts } from "@/lib/profile-data";
import { lastKnownTimeZone } from "@/lib/time-zone";

import { defineJob } from "./runner";

/** The key of drafting an application's message, to find it again after a reload. */
export const messageJobKey = (applicationId: string) => `message:${applicationId}`;

const STEPS: Partial<Record<(typeof MESSAGE_KINDS)[number], string>> = {
  "follow-up": "Drafting a follow-up",
  "thank-you": "Drafting a thank-you note",
  referral: "Drafting a referral ask",
  "hiring-manager": "Drafting a note to the hiring manager",
};

/**
 * Drafts a follow-up or an answer to the offer (E30-7, E30-8), and in the
 * Xperia fork a thank-you after an interview round or a message to one of
 * the application's contacts, and keeps it on the application, over any
 * draft before it. Only ever on a click, and never sent without the user.
 */
export const writeMessageJob = defineJob({
  type: "write-message",
  input: z.object({
    applicationId: z.string().min(1),
    kind: z.enum(MESSAGE_KINDS),
    /** The contact a referral ask or a note to the hiring manager is to (Xperia fork). */
    contactId: z.string().min(1).optional(),
    /** The round a thank-you is for (Xperia fork). */
    interviewId: z.string().min(1).optional(),
  }),
  result: messageDraftSchema,
  async run({ applicationId, kind, contactId, interviewId }, { step, signal }) {
    await step(STEPS[kind] ?? "Drafting your answer");
    const application = await prisma.application.findUniqueOrThrow({
      where: { id: applicationId },
      include: { offer: true, documents: { where: { kind: DocumentKind.EMAIL }, select: { units: true } } },
    });
    // Only what the message needs from a contact: never their notes or addresses, which stay out of the prompt.
    const [contact, interview] = await Promise.all([
      contactId && CONTACT_KINDS.includes(kind)
        ? prisma.contact.findFirst({ where: { id: contactId, applications: { some: { applicationId } } }, select: { id: true, name: true, title: true, company: true, relationship: true, email: true } })
        : null,
      interviewId && kind === "thank-you" ? prisma.interview.findFirst({ where: { id: interviewId, applicationId }, select: { id: true, round: true, people: true, thankYouPoints: true } }) : null,
    ]);
    if (CONTACT_KINDS.includes(kind) && !contact) throw new Error("That contact is no longer in this application. Add them again.");
    if (kind === "thank-you" && !interview) throw new Error("That interview round no longer exists.");
    const [provider, options, profile, facts, timeZone] = await Promise.all([
      getAiProvider(),
      loadTaskOptions(),
      profileOfApplication(application.frozen, application.profileId),
      loadFactTexts(applicationId),
      lastKnownTimeZone(),
    ]);
    const { offer } = application;
    const answersOffer = kind === "accept" || kind === "more" || kind === "decline";
    const { data, promptVersion } = await writeMessage(
      provider,
      {
        kind,
        name: profile.basics.name,
        profile,
        extracted: extractedOf(application),
        sent: application.sentAt ? formatDay(application.sentAt, timeZone) : null,
        offer: answersOffer ? { salary: offer?.salary ?? "", startDate: offer?.startDate ? formatCalendarDate(offer.startDate) : null, postedSalary: application.salary } : null,
        facts,
        recipient: contact ? { name: contact.name, title: contact.title, company: contact.company, relationship: relationshipLabel(contact.relationship) } : null,
        interview: interview ? { round: interview.round, people: interview.people, points: interview.thankYouPoints } : null,
        followUps: application.followUps,
      },
      { ...options, language: application.language || options.language, signal },
    );
    // To the contact, when it's to one; a thank-you to whoever the user met, which Dossier doesn't know; else to whoever the application's email went to, when there is one.
    const units = unitsSchema.safeParse(application.documents[0]?.units);
    const to = contact ? contact.email : kind === "thank-you" ? "" : units.success ? emailParts(units.data).to : "";
    const draft = {
      kind,
      to,
      subject: data.subject,
      body: data.body,
      writtenWith: promptVersion,
      at: new Date().toISOString(),
      ...(contact ? { contactId: contact.id } : {}),
      ...(interview ? { interviewId: interview.id } : {}),
    };
    await prisma.application.update({ where: { id: applicationId }, data: { messageDraft: draft } });
    return draft;
  },
});

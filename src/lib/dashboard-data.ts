import "server-only";

import { ApplicationStatus, EmailDirection } from "@/generated/prisma/enums";
import { dashboardFigures, type DashboardApplication, type DashboardFigures, type DashboardOptions } from "@/lib/dashboard";
import { latestContact } from "@/lib/application-flag";
import { channelOf } from "@/lib/contacts";
import { portalNames } from "@/lib/job-search/sources";
import { prisma } from "@/lib/prisma";

/**
 * Every dashboard figure, from all applications, archived ones included
 * (E9-6), for a period (E9-8), with the follow-up threshold and time zone
 * for Needs you (E9-9, E28-4).
 */
export async function loadDashboard(options: DashboardOptions = {}, now = new Date()): Promise<DashboardFigures> {
  return dashboardFigures(await loadDashboardApplications(now), now, options);
}

/** A status that means the employer answered (Xperia fork): anything past Sent but the user's own Declined or No response. */
const ANSWERS: readonly ApplicationStatus[] = [ApplicationStatus.SCREENING, ApplicationStatus.INTERVIEW, ApplicationStatus.OFFER, ApplicationStatus.ACCEPTED, ApplicationStatus.REJECTED];

/** Every application as the dashboard reads it; agent drafts count once they're approved (#195). */
export async function loadDashboardApplications(now = new Date()): Promise<DashboardApplication[]> {
  const applications = await prisma.application.findMany({
    where: { awaitingReview: false },
    select: {
      id: true,
      title: true,
      company: true,
      role: true,
      status: true,
      furthestStage: true,
      archivedAt: true,
      deadline: true,
      sentAt: true,
      nextInterviewAt: true,
      contactedAt: true,
      offer: { select: { decideBy: true } },
      createdAt: true,
      updatedAt: true,
      events: { select: { at: true, to: true }, orderBy: { at: "asc" } },
      // A reply in or a follow-up out restarts "Quiet for" (E29-7); the first one in is the first answer (Xperia fork).
      emails: { where: { dismissedAt: null }, select: { sentAt: true, direction: true }, orderBy: { sentAt: "asc" } },
      // Xperia fork: the follow-up sequence, the thank-you after a round, and what the funnel breaks down by.
      followUps: true,
      channel: true,
      origin: true,
      profile: { select: { name: true } },
      posting: { select: { source: true, via: true } },
      agentCandidate: { select: { source: true, via: true } },
      interviews: { where: { at: { lte: now }, thankYouSentAt: null }, select: { round: true, at: true }, orderBy: { round: "desc" }, take: 1 },
    },
  });
  return applications.map((application) => {
    const found = application.posting ?? application.agentCandidate;
    const firstAnswerEvent = application.events.find((event) => ANSWERS.includes(event.to))?.at ?? null;
    const firstMail = application.emails.find((email) => email.direction === EmailDirection.INCOMING && (!application.sentAt || email.sentAt >= application.sentAt))?.sentAt ?? null;
    const round = application.interviews[0];
    return {
      id: application.id,
      company: application.company.trim(),
      role: application.role.trim() || application.title.trim() || "Untitled application",
      status: application.status,
      furthestStage: application.furthestStage,
      archived: application.archivedAt !== null,
      deadline: application.deadline,
      lastStatusChange: application.events.at(-1)?.at ?? null,
      sentAt: application.sentAt,
      nextInterviewAt: application.nextInterviewAt,
      lastContactAt: latestContact(application.emails.at(-1)?.sentAt, application.contactedAt),
      decideBy: application.offer?.decideBy ?? null,
      createdAt: application.createdAt,
      updatedAt: application.updatedAt,
      followUps: application.followUps,
      thankYou: round?.at ? { round: round.round, at: round.at } : null,
      channel: channelOf({ channel: application.channel, origin: application.origin, fromPosting: found !== null }),
      portal: found ? found.via.trim() || portalNames([found.source]) : null,
      origin: application.origin,
      profile: application.profile?.name ?? null,
      firstResponseAt: [firstAnswerEvent, firstMail].filter((date): date is Date => date !== null).sort((a, b) => a.getTime() - b.getTime())[0] ?? null,
    };
  });
}

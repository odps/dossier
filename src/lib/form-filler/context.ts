import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { ApplicationStatus, DocumentKind } from "@/generated/prisma/enums";
import { unitsSchema } from "@/lib/application-data";
import { documentLabels } from "@/lib/document-labels";
import { profileOfApplication } from "@/lib/frozen-copy";
import { defaultFrame, letterText, withFrame } from "@/lib/letter-frame";
import { postingOf, WITH_POSTING } from "@/lib/preparation/posting";
import { approvalOf, loadPreparation } from "@/lib/preparation/store";
import type { PreparedAnswer } from "@/lib/preparation/types";
import { prisma } from "@/lib/prisma";
import { relevantMonths, relevantRolesOf, type ProfileData } from "@/lib/profile";
import { loadProfile } from "@/lib/profile-data";
import { workplaceFrom } from "@/lib/profile-workplace";
import { listProfiles, loadProfileSettings, profileIdOr, type ProfileSummary } from "@/lib/profiles";
import { loadSettings } from "@/lib/settings-data";
import { TONES } from "@/lib/tones";

import { buildAnswers } from "./answers";
import { applicationScore, matchApplication } from "./application-match";
import { autoFillDecision } from "./auto";
import type { Answers } from "./match";
import { preferenceExtras, profileExtrasFrom } from "./profile-extras";
import { isBookmarkletKey, loadSavedAnswers } from "./settings";

// (Xperia fork) What the /fill window needs: the applications to choose
// from, the one the page is for, and the answers from its profile.

/** An application as the /fill window lists it. */
type FillApplication = { id: string; company: string; role: string; hasResume: boolean; hasLetter: boolean };

export type FillContext = {
  /** Whether the window was opened by this install's current bookmarklet; only then may it fill the page. */
  linked: boolean;
  applications: FillApplication[];
  /** The application chosen, or found from the page; null for the profile alone. */
  applicationId: string | null;
  profiles: ProfileSummary[];
  profileId: string;
  answers: Answers;
  /** The answers made ready for this application; none without them. */
  prepared: PreparedAnswer[];
  /** Whether the user validated it in the queue, and nothing changed since. */
  approved: boolean;
  /** Whether the page may be filled without another click (autoFillDecision in auto.ts). */
  autoFill: "auto" | "ask";
};

/** How many applications the window offers, newest first. */
const LISTED = 200;

/** An application as its form's answers need it. */
const FOR_ANSWERS = {
  id: true,
  profileId: true,
  frozen: true,
  company: true,
  role: true,
  location: true,
  language: true,
  tone: true,
  documents: { select: { kind: true, units: true } },
} satisfies Prisma.ApplicationSelect;

/** Everything Dossier can answer a form with, for an application, or for a profile alone (`profileId`'s, or the first). */
export async function loadFormAnswers(applicationId: string | null, profileId: string | null = null): Promise<{ answers: Answers; applicationId: string | null; profileId: string; profile: ProfileData }> {
  const today = new Date(new Date().toISOString().slice(0, 10));
  const application = applicationId ? await prisma.application.findFirst({ where: { id: applicationId, archivedAt: null }, select: FOR_ANSWERS }) : null;
  const ownProfileId = await profileIdOr(application ? application.profileId : profileId);
  const [profile, profileRow, saved, settings, fields, own] = await Promise.all([
    application ? profileOfApplication(application.frozen, application.profileId) : loadProfile(ownProfileId),
    // The whole row: the extra fields may be columns of it (profile-extras.ts).
    prisma.profile.findUniqueOrThrow({ where: { id: ownProfileId } }),
    loadSavedAnswers(),
    loadSettings(),
    prisma.profileField.findMany({ select: { key: true, value: true } }),
    loadProfileSettings(ownProfileId),
  ]);

  let coverLetterText = "";
  const letter = application?.documents.find((document) => document.kind === DocumentKind.COVER_LETTER);
  const units = letter ? unitsSchema.safeParse(letter.units) : null;
  if (application && units?.success) {
    const frame = defaultFrame({ basics: profile.basics, company: application.company, location: application.location, date: today, dateFormat: settings.dateFormat, labels: documentLabels(application.language) });
    coverLetterText = letterText(withFrame(units.data, frame), TONES[application.tone].signOff);
  }

  const answers = buildAnswers({
    profile,
    extras: profileExtrasFrom(preferenceExtras(profile.preferences), profileRow, fields, profile.basics),
    saved,
    relocate: profileRow.workplaceSeenAt ? workplaceFrom(profileRow.workplace).relocate : null,
    application: application
      ? {
          role: application.role,
          coverLetterText,
          hasResume: application.documents.some((document) => document.kind === DocumentKind.RESUME),
          hasLetter: Boolean(letter),
        }
      : null,
    today,
  });
  // Years in the kind of work the profile is for (Which jobs count?, in the queue).
  const months = relevantMonths(profile, relevantRolesOf(profile, own.relevantRoles).ids, today);
  answers.relevantYears ??= months === null ? null : Math.floor(months / 12);
  return { answers, applicationId: application?.id ?? null, profileId: ownProfileId, profile };
}

/**
 * The context for a page. `applicationId` undefined finds the application
 * from the page; null means none (the profile alone, `profileId`'s or the first).
 * `origin` is where the page's message came from, as the browser says; `page`
 * is only the page's own word for where it is.
 */
export async function loadFillContext({
  key,
  origin,
  page,
  applicationId,
  profileId,
}: {
  key: string | null;
  origin: string | null;
  page: { url: string; title: string } | null;
  applicationId?: string | null;
  profileId: string | null;
}): Promise<FillContext> {
  const [linked, rows, profiles, settings] = await Promise.all([
    key ? isBookmarkletKey(key) : false,
    prisma.application.findMany({
      where: { archivedAt: null, awaitingReview: false },
      orderBy: { updatedAt: "desc" },
      take: LISTED,
      select: {
        id: true,
        company: true,
        role: true,
        postingUrl: true,
        documents: { select: { kind: true, updatedAt: true } },
        preparation: { select: { formUrl: true, approvedAt: true } },
      },
    }),
    listProfiles(),
    loadSettings(),
  ]);
  const applications = rows.map(({ id, company, role, documents }) => ({
    id,
    company,
    role,
    hasResume: documents.some((document) => document.kind === DocumentKind.RESUME),
    hasLetter: documents.some((document) => document.kind === DocumentKind.COVER_LETTER),
  }));
  const candidates = rows.map(({ documents, preparation, ...row }) => ({
    ...row,
    formUrl: preparation?.formUrl ?? "",
    approvedAt: approvalOf(
      preparation?.approvedAt ?? null,
      documents.filter((document) => document.kind !== DocumentKind.EMAIL),
    ),
  }));

  const chosen = applicationId === undefined ? (page ? matchApplication(page, candidates) : null) : applicationId;
  const { profile, ...found } = await loadFormAnswers(chosen, profileId);
  void profile;
  const preparation = found.applicationId ? await loadPreparation(found.applicationId) : null;

  let autoFill: FillContext["autoFill"] = "ask";
  if (linked && origin && page && found.applicationId && preparation?.approvedAt) {
    const application = await prisma.application.findUniqueOrThrow({ where: { id: found.applicationId }, select: { ...WITH_POSTING, role: true, status: true, sentAt: true } });
    const { atsRef } = await postingOf(application);
    autoFill = autoFillDecision({
      enabled: settings.formAutoFill === "approved",
      linked,
      origin,
      page,
      postingUrl: application.postingUrl,
      formUrl: preparation.formUrl,
      atsRef,
      score: applicationScore(page, { id: found.applicationId, company: application.company, role: application.role, postingUrl: application.postingUrl, formUrl: preparation.formUrl }),
      approvedAt: preparation.approvedAt,
      filledAt: preparation.filledAt,
      sent: application.sentAt !== null || application.status !== ApplicationStatus.DRAFT,
      now: new Date(),
    });
  }
  return { linked, applications, profiles, ...found, prepared: preparation?.answers ?? [], approved: Boolean(preparation?.approvedAt), autoFill };
}

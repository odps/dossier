import "server-only";

import { DocumentKind } from "@/generated/prisma/enums";
import { unitsSchema } from "@/lib/application-data";
import { documentLabels } from "@/lib/document-labels";
import { profileOfApplication } from "@/lib/frozen-copy";
import { defaultFrame, letterText, withFrame } from "@/lib/letter-frame";
import type { PreparedAnswer } from "@/lib/preparation/types";
import { prisma } from "@/lib/prisma";
import { loadProfile } from "@/lib/profile-data";
import { workplaceFrom } from "@/lib/profile-workplace";
import { listProfiles, profileIdOr, type ProfileSummary } from "@/lib/profiles";
import { loadSettings } from "@/lib/settings-data";
import { TONES } from "@/lib/tones";

import { buildAnswers } from "./answers";
import { matchApplication } from "./application-match";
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
  /** The answers made ready for this application and validated in the queue; none without them. */
  prepared: PreparedAnswer[];
  /** Whether the page may be filled without another click (autoFillDecision in auto.ts). */
  autoFill: "auto" | "ask";
};

/** How many applications the window offers, newest first. */
const LISTED = 200;

/**
 * The context for a page. `applicationId` undefined finds the application
 * from the page; null means none (the profile alone, `profileId`'s or the first).
 * `origin` is where the page's message came from, as the browser says; `page`
 * is only the page's own word for where it is.
 */
export async function loadFillContext({
  key,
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
  const today = new Date(new Date().toISOString().slice(0, 10));
  const [linked, rows, profiles, saved, settings, fields] = await Promise.all([
    key ? isBookmarkletKey(key) : false,
    prisma.application.findMany({
      where: { archivedAt: null, awaitingReview: false },
      orderBy: { updatedAt: "desc" },
      take: LISTED,
      select: { id: true, company: true, role: true, postingUrl: true, documents: { select: { kind: true } } },
    }),
    listProfiles(),
    loadSavedAnswers(),
    loadSettings(),
    prisma.profileField.findMany({ select: { key: true, value: true } }),
  ]);
  const applications = rows.map(({ id, company, role, documents }) => ({
    id,
    company,
    role,
    hasResume: documents.some((document) => document.kind === DocumentKind.RESUME),
    hasLetter: documents.some((document) => document.kind === DocumentKind.COVER_LETTER),
  }));

  const chosen = applicationId === undefined ? (page ? matchApplication(page, rows) : null) : applicationId;
  const application = chosen
    ? await prisma.application.findFirst({
        where: { id: chosen, archivedAt: null },
        select: {
          id: true,
          profileId: true,
          frozen: true,
          company: true,
          role: true,
          location: true,
          language: true,
          tone: true,
          documents: { select: { kind: true, units: true } },
        },
      })
    : null;

  const ownProfileId = await profileIdOr(application ? application.profileId : profileId);
  const [profile, profileRow] = await Promise.all([
    application ? profileOfApplication(application.frozen, application.profileId) : loadProfile(ownProfileId),
    // The whole row: the extra fields may be columns of it (profile-extras.ts).
    prisma.profile.findUniqueOrThrow({ where: { id: ownProfileId } }),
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
  return { linked, applications, applicationId: application?.id ?? null, profiles, profileId: ownProfileId, answers, prepared: [], autoFill: "ask" };
}

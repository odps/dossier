import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { DocumentKind } from "@/generated/prisma/enums";
import { unitsSchema } from "@/lib/application-data";
import { answerRef, sameRef } from "@/lib/form-filler/prepared";
import { forbiddenFillHost } from "@/lib/form-filler/origin";
import type { FieldKind } from "@/lib/form-filler/types";
import { atsFormUrl, parseAtsRef } from "@/lib/job-search/ats";
import { safeLink } from "@/lib/job-search/search";
import { prisma } from "@/lib/prisma";
import { relevantRolesOf } from "@/lib/profile";
import { loadProfile } from "@/lib/profile-data";
import { listProfiles, loadProfileSettings } from "@/lib/profiles";
import { countOpenQuestions, openQuestions } from "@/lib/questions/store";
import type { QuestionView } from "@/lib/questions/types";
import type { FitWarning } from "@/lib/scoring/factors";

import { storedFields } from "./job";
import { fitOf, postingOf, WITH_POSTING } from "./posting";
import { approvalOf, readAnswers, readReview, UNSENT } from "./store";
import { FORM_SOURCES, PREPARATION_STAGES, type FormSourceId, type PreparationStage, type PreparedAnswer, type Review } from "./types";

// (Xperia fork) "Ready to validate" (/queue): the applications made ready,
// and the questions only the user can answer.

/** A prepared answer as the queue shows it: with its question as the form writes it. */
export type QueueAnswer = PreparedAnswer & { label: string; help: string; kind: FieldKind; choices: string[] };

export type QueueItem = {
  applicationId: string;
  role: string;
  company: string;
  /** 1 to 10 (src/lib/scoring/options.ts). */
  odds: number | null;
  verdict: string;
  warnings: FitWarning[];
  /** The employer no longer lists it. */
  closed: boolean;
  deadline: string | null;
  stage: PreparationStage;
  /** What didn't work, or why it waits. */
  error: string | null;
  formSource: FormSourceId | "";
  /** Where "Open the form" goes. */
  openUrl: string;
  /** Its only link is to a site Dossier never fills: the answers are to copy. */
  copyOnly: boolean;
  /** A draft of the job agent's, not approved yet. */
  fromAgent: boolean;
  answers: QueueAnswer[];
  review: Review | null;
  /** The tailored resume and the letter, as text to read here. */
  documents: { kind: "RESUME" | "COVER_LETTER"; parts: { label: string; text: string }[] }[];
  /** Its own: claims in its documents to confirm. */
  questions: QuestionView[];
  approvedAt: string | null;
  filledAt: string | null;
};

/** Not sent, and not put off. */
const inQueue = (now: Date): Prisma.PreparationWhereInput => ({ application: UNSENT, OR: [{ snoozedUntil: null }, { snoozedUntil: { lte: now } }] });

const hostOf = (url: string): string => {
  try {
    return new URL(url).hostname;
  } catch {
    return "";
  }
};

/** The address to open, the form's own before the posting's, and whether Dossier may fill it. A site it never fills comes last. */
function whereToApply(addresses: readonly string[]): { openUrl: string; copyOnly: boolean } {
  const links = addresses.map(safeLink).filter(Boolean);
  const fillable = links.find((link) => !forbiddenFillHost(hostOf(link)));
  return { openUrl: fillable ?? links[0] ?? "", copyOnly: !fillable && links.length > 0 };
}

/** What's to do first, then what's still being made. */
const STAGE_ORDER: Record<PreparationStage, number> = { "needs-you": 0, ready: 0, failed: 1, preparing: 2, queued: 2 };
const last = Number.POSITIVE_INFINITY;

/** `questions` are the shared ones; `roles` the profiles whose relevant roles the user hasn't said. */
export async function loadQueue(now: Date = new Date()): Promise<{
  items: QueueItem[];
  questions: QuestionView[];
  roles: { profileId: string; profileName: string; options: { id: string; label: string; guessed: boolean }[] }[];
}> {
  const [rows, open, roles] = await Promise.all([
    prisma.preparation.findMany({
      where: inQueue(now),
      include: { application: { select: { ...WITH_POSTING, id: true, role: true, deadline: true, awaitingReview: true, documents: { select: { kind: true, units: true, updatedAt: true } } } } },
    }),
    openQuestions(),
    rolesToAsk(),
  ]);

  const items = await Promise.all(
    rows.map(async (row) => {
      const { application } = row;
      const [posting, fit] = await Promise.all([postingOf(application), fitOf(application)]);
      const ref = parseAtsRef(posting.atsRef);
      const fields = storedFields(row.formFields).map((field) => ({ field, ref: answerRef(field) }));
      const documents = application.documents.filter((document) => document.kind !== DocumentKind.EMAIL);
      const item: QueueItem = {
        applicationId: application.id,
        role: application.role.trim() || application.title.trim() || "Untitled application",
        company: application.company.trim(),
        odds: fit.odds ?? row.odds,
        verdict: fit.verdict,
        warnings: fit.warnings,
        closed: posting.found?.openState === "closed",
        deadline: application.deadline?.toISOString().slice(0, 10) ?? null,
        stage: PREPARATION_STAGES.find((stage) => stage === row.stage) ?? "queued",
        error: row.error,
        formSource: FORM_SOURCES.find((source) => source === row.formSource) ?? "",
        ...whereToApply([row.formUrl, ref ? atsFormUrl(ref) : "", application.postingUrl, posting.found?.url ?? ""]),
        fromAgent: application.awaitingReview,
        answers: readAnswers(row.answersEnc).flatMap((answer) => {
          const field = fields.find((entry) => sameRef(entry.ref, answer.ref))?.field;
          return field ? [{ ...answer, label: field.label || field.placeholder || field.name, help: field.description, kind: field.kind, choices: field.options }] : [];
        }),
        review: readReview(row.reviewEnc),
        documents: ([DocumentKind.RESUME, DocumentKind.COVER_LETTER] as const).flatMap((kind) => {
          const units = unitsSchema.safeParse(documents.find((document) => document.kind === kind)?.units);
          return units.success ? [{ kind, parts: units.data.filter((unit) => unit.text.trim()).map(({ label, text }) => ({ label, text })) }] : [];
        }),
        questions: open.filter((question) => question.applicationId === application.id),
        approvedAt: approvalOf(row.approvedAt, documents)?.toISOString() ?? null,
        filledAt: row.filledAt?.toISOString() ?? null,
      };
      return { item, at: row.createdAt.getTime() };
    }),
  );
  items.sort(
    (a, b) =>
      STAGE_ORDER[a.item.stage] - STAGE_ORDER[b.item.stage] ||
      Number(a.item.closed) - Number(b.item.closed) ||
      // ISO dates order as text; none comes last.
      (a.item.deadline ?? "9999").localeCompare(b.item.deadline ?? "9999") ||
      (b.item.odds ?? -last) - (a.item.odds ?? -last) ||
      a.at - b.at,
  );
  return { items: items.map(({ item }) => item), questions: open.filter((question) => question.applicationId === null), roles };
}

/** Each profile's paid roles, for the ones whose relevant roles the user hasn't said, with Dossier's guess. */
async function rolesToAsk(): Promise<Awaited<ReturnType<typeof loadQueue>>["roles"]> {
  const asked = [];
  for (const { id, name } of await listProfiles()) {
    if ((await loadProfileSettings(id)).relevantRoles !== null) continue;
    const profile = await loadProfile(id);
    const guess = relevantRolesOf(profile, null).ids ?? [];
    // The roles monthsOf counts: the paid ones, and the entries of sections that count as work.
    const roles = [
      ...profile.experience.filter((role) => !role.volunteering).map((role) => ({ id: role.id, names: [role.role, role.company] })),
      ...profile.customSections.filter((section) => section.countsAs === "WORK_EXPERIENCE" && section.format === "ENTRIES").flatMap((section) => section.items.map((item) => ({ id: item.id, names: [item.title, item.subtitle] }))),
    ];
    const options = roles.map(({ id: role, names }) => ({ id: role, label: names.map((text) => text.trim()).filter(Boolean).join(" · ") || "Untitled role", guessed: guess.includes(role) }));
    if (options.length > 0) asked.push({ profileId: id, profileName: name, options });
  }
  return asked;
}

/** For the menu's count, without decrypting anything. `ready` are the ones to look at, those that still need an answer included. */
export async function countQueue(now: Date = new Date()): Promise<{ ready: number; questions: number }> {
  const [ready, questions] = await Promise.all([prisma.preparation.count({ where: { ...inQueue(now), stage: { in: ["ready", "needs-you"] } } }), countOpenQuestions()]);
  return { ready, questions };
}

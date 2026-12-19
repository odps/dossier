import "server-only";

import type { AgentCandidate, Posting } from "@/generated/prisma/client";
import { breakdownOf } from "@/lib/fit";
import { atsKey, atsRefOf } from "@/lib/job-search/ats";
import type { FoundPosting } from "@/lib/job-search/search";
import { prisma } from "@/lib/prisma";
import { profileIdOr } from "@/lib/profiles";
import type { FitWarning } from "@/lib/scoring/factors";
import { oddsOf } from "@/lib/scoring/options";

// (Xperia fork) The posting an application was made from: the library's, the
// one its agent candidate was found as, or only the link the user gave.

type Stored = { atsRef: string; signals: unknown; openState: string; openCheckedAt: Date | null };
export type ApplicationPosting = {
  /** In the shape searches give it, for checking whether it's still open; null without any link. */
  found: (FoundPosting & Partial<Stored>) | null;
  /** In the library, so a check can be kept with it. */
  stored: boolean;
  /** atsKey of the employer's own posting, or "". */
  atsRef: string;
};

const foundOf = (row: Posting | AgentCandidate): FoundPosting => ({
  source: row.source,
  externalId: row.externalId,
  title: row.title,
  company: row.company,
  place: row.place,
  remote: row.remote,
  salary: row.salary,
  postedAt: row.postedAt?.toISOString() ?? null,
  url: row.url,
  via: row.via,
  description: row.description,
  complete: row.complete,
});

type Linked = { profileId: string | null; postingUrl: string; title: string; company: string; location: string; posting: Posting | null; agentCandidate: AgentCandidate | null };

/** What to select on an application for postingOf(). */
export const WITH_POSTING = { profileId: true, postingUrl: true, title: true, company: true, location: true, posting: true, agentCandidate: true } as const;

export async function postingOf(application: Linked): Promise<ApplicationPosting> {
  const { agentCandidate: candidate, postingUrl } = application;
  // A draft of the agent's isn't linked to its posting until it's approved.
  const row = application.posting ?? (candidate ? await prisma.posting.findUnique({ where: { source_externalId: { source: candidate.source, externalId: candidate.externalId } } }) : null);
  const from = row ?? candidate;
  const found: ApplicationPosting["found"] = from
    ? { ...foundOf(from), ...(row ? { atsRef: row.atsRef, signals: row.signals, openState: row.openState, openCheckedAt: row.openCheckedAt } : {}) }
    : postingUrl
      ? { source: "LINK", externalId: postingUrl, title: application.title, company: application.company, place: application.location, remote: null, salary: "", postedAt: null, url: postingUrl, via: "", description: "", complete: true }
      : null;
  if (!found) return { found, stored: false, atsRef: "" };
  // The link the user keeps on the application says it too, when the source's doesn't.
  const ref = atsRefOf(found, found.atsRef) ?? (postingUrl ? atsRefOf({ source: "LINK", externalId: "", url: postingUrl }) : null);
  return { found, stored: row !== null, atsRef: ref ? atsKey(ref) : "" };
}

/**
 * What its score says of it, for its own profile: the odds, the verdict, the
 * warnings and the posting's instructions for AI tools. A hand-made
 * application may have none.
 */
export async function fitOf({ profileId, posting, agentCandidate }: Pick<Linked, "profileId" | "posting" | "agentCandidate">): Promise<{
  odds: number | null;
  verdict: string;
  warnings: FitWarning[];
  aiInstructions: string[];
}> {
  const from = posting ?? agentCandidate;
  const score = from
    ? await prisma.postingScore.findUnique({ where: { source_externalId_profileId: { source: from.source, externalId: from.externalId, profileId: await profileIdOr(profileId) } }, select: { breakdown: true } })
    : null;
  const breakdown = breakdownOf(score?.breakdown ?? null);
  return { odds: oddsOf(breakdown)?.score ?? agentCandidate?.odds ?? null, verdict: breakdown?.verdict ?? "", warnings: breakdown?.warnings ?? [], aiInstructions: breakdown?.aiInstructions ?? [] };
}

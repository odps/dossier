import { createHash } from "node:crypto";

import type { Prisma } from "@/generated/prisma/client";
import { companyKey } from "@/lib/dedupe";
import { linkKey, type FoundPosting } from "@/lib/job-search/search";
import type { Breakdown } from "@/lib/scoring/factors";
import { coverageOf, type Coverage } from "@/lib/posting-coverage";
import { oddsOf } from "@/lib/scoring/options";

// The job agent's candidates (E16): postings it found and scored. A dismissed
// one stays, so the posting never comes back, but keeps only what dedupe
// needs.

/** Lower case, letters and digits only, accents dropped: "Café  GmbH" and "cafe gmbh" are the same. */
const normal = (value: string) =>
  value
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/**
 * The dedupe key: a hash of the link without tracking parameters, else of
 * company, title and place, so the same job found through another source or
 * in a later run matches. A posting with none of those falls back to its
 * source's id.
 */
export function agentDedupeKey(posting: Pick<FoundPosting, "source" | "externalId" | "url" | "title" | "company" | "place">): string {
  const link = linkKey(posting.url);
  // The company without its legal form: "Acme S.L." and "Acme" are one (audit §3).
  const facts = [companyKey(posting.company), normal(posting.title), normal(posting.place)];
  const basis = link ? `link:${link}` : facts.some(Boolean) ? `job:${facts.join("|")}` : `id:${posting.source}:${posting.externalId}`;
  return createHash("sha256").update(basis).digest("hex");
}

/** A posting as a new candidate, with its score. */
export function candidateData(posting: FoundPosting, score: { score: number; reasons: string[]; redFlags: string[]; breakdown?: Breakdown | null }): Prisma.AgentCandidateCreateInput {
  const coverage = coverageOf(score);
  return {
    source: posting.source,
    externalId: posting.externalId,
    title: posting.title,
    company: posting.company,
    place: posting.place,
    remote: posting.remote,
    salary: posting.salary,
    postedAt: posting.postedAt ? new Date(posting.postedAt) : null,
    url: posting.url,
    via: posting.via,
    description: posting.description,
    complete: posting.complete,
    score: score.score,
    reasons: score.reasons,
    redFlags: score.redFlags,
    covered: coverage.hit,
    requirements: coverage.total,
    mustMissing: coverage.mustMissing,
    odds: score.breakdown ? (oddsOf(score.breakdown)?.score ?? null) : null,
    dedupeKey: agentDedupeKey(posting),
  };
}

/**
 * What a dismissed candidate gives up (#191): everything but its source, the
 * source's id, its dedupe key, title and company, which say what it was.
 */
export const DISMISSED_TRIM = {
  place: "",
  remote: null,
  salary: "",
  postedAt: null,
  url: "",
  via: "",
  description: "",
  complete: false,
  reasons: [],
  redFlags: [],
  odds: null,
  error: null,
  applicationId: null,
} satisfies Prisma.AgentCandidateUncheckedUpdateInput;

/** A JSON list of strings, as reasons and red flags are stored; anything else reads as none. */
export function stringsOf(value: Prisma.JsonValue | null): string[] {
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string") : [];
}

/** A candidate's coverage, as stored with it. */
export const candidateCoverage = (candidate: { covered: number; requirements: number; mustMissing: number }): Coverage => ({
  hit: candidate.covered,
  total: candidate.requirements,
  mustMissing: candidate.mustMissing,
});

/**
 * Why a run left a posting unscored (E32-5, PL3). Under the cut-off isn't kept: it follows the cut-off as it is now.
 * (Xperia fork) Also when it's a job already seen, has no text to judge or is closed (screen.ts).
 */
export type SkipReason = "budget" | "known" | "dismissed" | "duplicate" | "no-text" | "closed" | FitSkip;

/**
 * Why a run left a posting out before scoring it, by where it is or its
 * level against the profile (audit §3, priority 6). Kept as a skip, so a
 * later run looks again once the profile changes.
 */
export type FitSkip = "place" | "remote" | "onsite" | "level" | "years";

/** A skip as the Skipped tab says it. */
export const SKIP_WORDS: Record<SkipReason, string> = {
  budget: "Past the run's scoring limit: it stays in Positions unscored",
  known: "Already in Positions: saved, applied for or archived",
  dismissed: "Dismissed earlier",
  duplicate: "Looks like the same job as another posting",
  "no-text": "No text to judge: open it and paste it",
  closed: "No longer open on the employer's site",
  place: "On-site or hybrid somewhere the profile doesn't work: change it in Profile → Jobs it's for",
  remote: "Remote, but not from where the profile takes remote work",
  onsite: "On-site or hybrid, and the profile only takes remote work",
  level: "Two or more levels away from the profile's levels",
  years: "Asks for far more years than you have in this kind of work",
};

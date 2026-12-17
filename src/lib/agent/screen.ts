import "server-only";

import { maybeSameJob, titleKey } from "@/lib/dedupe";
import { atsRefFromUrl, atsRefOf, isAtsSystem, isFreehireAts } from "@/lib/job-search/ats";
import { enrichPosting, textOf } from "@/lib/job-search/enrich";
import { addSignals, checkOpen, saveOpenCheck, withStored, type OpenCheck } from "@/lib/job-search/open-check";
import { postingKey, type FoundPosting, type SearchQuery } from "@/lib/job-search/search";
import { signalsOf } from "@/lib/job-search/signals";
import { prisma } from "@/lib/prisma";

import type { FitSkip, SkipReason } from "./candidates";
import { fitSkip, type FitProfile } from "./fit-filter";

// (Xperia fork) What a run finds out about a posting before it spends AI on
// it: whether it fits where and at what level the profile works, is a job
// already seen, has a text to judge and is still open. Asks no AI.

const DAY_MS = 86_400_000;
/** How far back a posting counts as the same opening. */
const RECENT_DAYS = 60;

/** A posting from the last 60 days, to compare with. Its description is read only when the title matches. */
export type RecentPosting = { key: string; title: string; place: string; company: string; remote: boolean | null; url: string };

/** The posting, with its whole text when it was found, and why it isn't worth scoring, if so. */
export type Screened = { posting: FoundPosting; skip?: undefined } | { posting: FoundPosting; skip: SkipReason };

type Query = Pick<SearchQuery, "place" | "remoteOnly" | "country">;

export const recentOf = (posting: FoundPosting): RecentPosting => ({ key: postingKey(posting), title: posting.title, place: posting.place, company: posting.company, remote: posting.remote, url: posting.url });

/**
 * The postings a new one may be the same job as: those the agent scored in
 * the last 60 days, and those the user saved or applied for. Not the rest:
 * two copies nobody has looked at mustn't each be left out for the other.
 */
export async function recentPostings(now: Date): Promise<RecentPosting[]> {
  const since = new Date(now.getTime() - RECENT_DAYS * DAY_MS);
  const select = { source: true, externalId: true, title: true, company: true, place: true, remote: true, url: true } as const;
  const [scored, kept] = await Promise.all([
    prisma.agentCandidate.findMany({ where: { skipReason: null, status: { not: "DISMISSED" }, createdAt: { gte: since } }, select }),
    prisma.posting.findMany({ where: { dismissedAt: null, lastFoundAt: { gte: since }, OR: [{ savedAt: { not: null } }, { applicationId: { not: null } }] }, select }),
  ]);
  return [...new Map([...scored, ...kept].map((row) => [postingKey(row), { key: postingKey(row), title: row.title, place: row.place, company: row.company, remote: row.remote, url: row.url }])).values()];
}

/** Why none of these profiles can take a posting, or null when one may. */
export function misfit(posting: FoundPosting, profiles: readonly FitProfile[], query: Query): FitSkip | null {
  const reasons = profiles.map((profile) => fitSkip(posting, profile, query));
  return reasons.length === 0 || reasons.includes(null) ? null : reasons[0];
}

/** The stored text of a posting given by its key. */
async function storedText(key: string): Promise<string> {
  const at = key.indexOf(":");
  const source_externalId = { source: key.slice(0, at), externalId: key.slice(at + 1) };
  const row = await prisma.posting.findUnique({ where: { source_externalId }, select: { description: true } });
  return row?.description || ((await prisma.agentCandidate.findUnique({ where: { source_externalId }, select: { description: true } }))?.description ?? "");
}

/** The posting seen before that looks like the same job, by its key, or null. */
async function seenAs(posting: FoundPosting, recent: readonly RecentPosting[]): Promise<string | null> {
  const key = postingKey(posting);
  const title = titleKey(posting.title);
  if (!title) return null;
  for (const other of recent) {
    if (other.key === key || titleKey(other.title) !== title) continue;
    if (maybeSameJob(posting, { ...other, description: await storedText(other.key) })) return other.key;
  }
  return null;
}

export async function screenPosting(
  posting: FoundPosting,
  context: {
    profiles: readonly FitProfile[];
    query: Query;
    recent: readonly RecentPosting[];
    lookForOriginal: boolean;
    signal: AbortSignal;
    now: Date;
  },
): Promise<Screened> {
  const { profiles, query, recent, signal, now } = context;
  const misfits = misfit(posting, profiles, query);
  if (misfits) return { posting, skip: misfits };

  const duplicateOf = async (candidate: FoundPosting) => {
    const same = await seenAs(candidate, recent);
    if (same) await addSignals(candidate, { sameAs: same });
    return same !== null;
  };
  if (await duplicateOf(posting)) return { posting, skip: "duplicate" };

  const enriched = await enrichPosting(posting, query.country, { signal, lookForOriginal: context.lookForOriginal });
  let whole = enriched.posting;
  if (signal.aborted) return { posting: whole };
  if (enriched.changed) {
    // The whole text may say what the start didn't: the years it asks for, or that it's a job seen before.
    const after = misfit(whole, profiles, query);
    if (after) return { posting: whole, skip: after };
    if (await duplicateOf(whole)) return { posting: whole, skip: "duplicate" };
  }

  const stored = await withStored(whole);
  // On the company's own board in today's search: it's open, with nothing to ask.
  const onBoardNow = isAtsSystem(whole.source) && stored.lastFoundAt !== null && Math.abs(now.getTime() - stored.lastFoundAt.getTime()) < DAY_MS;
  const check: OpenCheck = onBoardNow
    ? { state: "open", checkedAt: now, atsRef: atsRefOf(whole, stored.atsRef), signals: { ...signalsOf(stored.signals), misses: 0, how: "search", lastSeenAt: now.toISOString() } }
    : await checkOpen(stored, { signal, now });
  if (signal.aborted) return { posting: whole };
  await saveOpenCheck(whole, check);
  if (check.state === "closed") return { posting: whole, skip: "closed" };
  if (textOf(whole) === "none" && check.text && check.text.length > whole.description.length) {
    whole = { ...whole, description: check.text, complete: true };
    const after = misfit(whole, profiles, query);
    if (after) return { posting: whole, skip: after };
  }
  return textOf(whole) === "none" ? { posting: whole, skip: "no-text" } : { posting: whole };
}

const words = (text: string) => titleKey(text).split(" ").filter(Boolean);

/**
 * In a run that looks for older postings too, when a posting came out says
 * little: the ones most like the profile's target roles first, then those on
 * an employer's own system, whose openness can be checked. The order given
 * breaks ties.
 */
export function byPromise(postings: readonly FoundPosting[], targetRoles: readonly string[]): FoundPosting[] {
  const roles = targetRoles.map(words).filter((role) => role.length > 0);
  const promise = (posting: FoundPosting) => {
    const title = new Set(words(posting.title));
    const likeness = Math.max(0, ...roles.map((role) => role.filter((word) => title.has(word)).length / role.length));
    const checkable = isAtsSystem(posting.source) || isFreehireAts(posting.via) || atsRefFromUrl(posting.url) !== null;
    return likeness * 2 + (checkable ? 1 : 0);
  };
  return postings
    .map((posting, index) => ({ posting, index, promise: promise(posting) }))
    .toSorted((a, b) => b.promise - a.promise || a.index - b.index)
    .map((entry) => entry.posting);
}

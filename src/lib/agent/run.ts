import "server-only";

import { z } from "zod";

import { Prisma } from "@/generated/prisma/client";
import { AgentCandidateStatus } from "@/generated/prisma/enums";
import { automaticAiBudget } from "@/lib/ai/budget";
import { AiError } from "@/lib/ai/errors";
import { dayOf } from "@/lib/calendar-view";
import { credentialsFor, enabledPortals, loadJobSearchConfig, type JobSearchConfig } from "@/lib/job-search/config";
import { targetRolesSchema } from "@/lib/job-preferences";
import { countryCodeFor, countryName } from "@/lib/job-search/countries";
import { needsText } from "@/lib/job-search/enrich";
import { JobSearchError } from "@/lib/job-search/errors";
import { closedAmong } from "@/lib/job-search/open-check";
import { postingKey, type FoundPosting, type JobSource, type SearchPortal, type SearchQuery } from "@/lib/job-search/search";
import { sourceCovers, sourceInfo } from "@/lib/job-search/sources";
import { startJob, type JobContext } from "@/lib/jobs/runner";
import { portalsOf, postingsOfSearch } from "@/lib/library";
import { logServerError } from "@/lib/log";
import type { EventData } from "@/lib/notifications/events";
import { emit } from "@/lib/notifications/notify";
import { runPortals } from "@/lib/posting-searches";
import { byBestFit, coverageOf, coversLine, passes } from "@/lib/posting-coverage";
import { saveScore } from "@/lib/posting-scores";
import { postingStates } from "@/lib/postings";
import { prisma } from "@/lib/prisma";
import { askAboutRepeatedSkills } from "@/lib/questions/skills";
import { inBatches } from "@/lib/query-batches";
import { levelsProblem, listProfiles, loadProfileLevels, loadProfileWorkplace, profileIdOr, type LevelsProblem } from "@/lib/profiles";
import { breakdownOf, type PostingFit } from "@/lib/fit";
import { loadPostingScorer, loadScoringProfile, scoringProblem } from "@/lib/scoring";
import { oddsOf } from "@/lib/scoring/options";
import type { ScoringProfile } from "@/lib/scoring/questions";
import { loadSettings } from "@/lib/settings-data";
import { agentCoversOf, type SettingsData, type AgentSearchRun } from "@/lib/settings";
import { lastKnownTimeZone } from "@/lib/time-zone";

import { attributeAgentCandidates } from "./attribution";
import { agentDedupeKey, candidateCoverage, candidateData, stringsOf, type FitSkip, type SkipReason } from "./candidates";
import { agentDraftJob, draftJobKey, foundFromCandidate } from "./draft";
import type { FitProfile } from "./fit-filter";
import { AGENT_MAX_PAGES_PER_SEARCH, AGENT_MAX_SLOTS_PER_RUN } from "./limits";
import { reconcileInterruptedRuns, recordRunEnd, recordSourceRequest, releaseSlots, reserveRun } from "./runs";
import { listAgentSearches } from "./searches";
import { withAgentScanLock } from "./scan-lock";
import { agentSearchSetupProblem, type SavedAgentSearch } from "./search";
import { byPromise, misfit, recentOf, recentPostings, screenPosting } from "./screen";

// One run: collect every enabled recurring search, then fairly evaluate
// new postings under shared score/draft limits. It never sends anything.
// Adapted from avinashbatchala's fork of Dossier. Since E22-8 (#394) each
// search asks every portal switched on that covers its country, as a search
// in Positions does, and what it finds lands in the library, "Found by the
// agent". The Bundesagentur für Arbeit is never asked (#223).

export const agentScanResultSchema = z.object({
  /** Postings the source returned. */
  found: z.number().int().min(0),
  /** Of those, the ones not seen before. */
  fresh: z.number().int().min(0),
  scored: z.number().int().min(0),
  drafted: z.number().int().min(0),
  /** Found but seen before: saved, dismissed or applied for in Find jobs, or a candidate already. */
  skipped: z.number().int().min(0),
  /** What to tell the user. */
  message: z.string(),
});
export type AgentScanResult = z.infer<typeof agentScanResultSchema>;

const stopped = (message: string): AgentScanResult => ({ found: 0, fresh: 0, scored: 0, drafted: 0, skipped: 0, message });

/** Why the agent can't run at all, in words, or null when it's set up. */
export async function agentSetupProblem(): Promise<string | null> {
  const [searches, config] = await Promise.all([listAgentSearches(), loadJobSearchConfig()]);
  return setupProblemFor(searches, config);
}

/** "JSearch: The portal couldn't be reached.", unless the message names the portal already. */
const withName = (id: string, message: string) => (message.startsWith(sourceInfo(id).name) ? message : `${sourceInfo(id).name}: ${message}`);

/** Why a portal can't be asked (a key missing), or null. */
function portalProblem(config: JobSearchConfig, id: JobSource): string | null {
  try {
    credentialsFor(config, id);
    return null;
  } catch (error) {
    if (error instanceof JobSearchError) return error.message;
    throw error;
  }
}

/**
 * The portals the agent asks: those switched on, with what they need saved,
 * except the Bundesagentur für Arbeit, whose terms forbid searching on one's
 * own most clearly (#223).
 */
export function agentPortals(config: JobSearchConfig): JobSource[] {
  return enabledPortals(config).filter((id) => id !== "ARBEITSAGENTUR" && portalProblem(config, id) === null);
}

/** Each enabled search with the portals it goes to: the agent's that cover its country. */
export function agentPlan(searches: readonly SavedAgentSearch[], config: JobSearchConfig): { search: SavedAgentSearch; portals: JobSource[] }[] {
  const portals = agentPortals(config);
  return searches.filter((search) => search.enabled).map((search) => ({ search, portals: portals.filter((id) => sourceCovers(id, search.query.country)) }));
}

/** The requests a run sends, one per search and portal, by portal: what the daily budget counts. */
export const planSlots = (plan: ReturnType<typeof agentPlan>): JobSource[] => plan.flatMap((entry) => entry.portals);

/**
 * Whether a search looks past the first page (audit §3): when it asks for
 * recent postings only, so a later page is still new, not old ones.
 * (Xperia fork) A `backlog` run wants the old ones too.
 */
export const wantsMorePages = (query: Pick<SearchQuery, "postedWithin">, backlog = false) => backlog || query.postedWithin !== "any";

/** The pages after the first a run would like, a round at a time, so the first searches don't take them all. */
export function morePagesWanted(plan: ReturnType<typeof agentPlan>, backlog = false): JobSource[] {
  const wanted: JobSource[] = [];
  for (let round = 1; round < AGENT_MAX_PAGES_PER_SEARCH; round++) {
    for (const { search, portals } of plan) if (wantsMorePages(search.query, backlog)) wanted.push(...portals);
  }
  return wanted;
}

/** The pages after the first each search may ask each portal for, by search id then portal, from the slots reserved for them. */
export function allotPages(plan: ReturnType<typeof agentPlan>, granted: readonly string[], backlog = false): Map<string, Map<string, number>> {
  const left = new Map<string, number>();
  for (const portal of granted) left.set(portal, (left.get(portal) ?? 0) + 1);
  const allotted = new Map<string, Map<string, number>>();
  for (let round = 1; round < AGENT_MAX_PAGES_PER_SEARCH; round++) {
    for (const { search, portals } of plan) {
      if (!wantsMorePages(search.query, backlog)) continue;
      for (const id of portals) {
        if ((left.get(id) ?? 0) <= 0) continue;
        left.set(id, left.get(id)! - 1);
        const pages = allotted.get(search.id) ?? new Map<string, number>();
        pages.set(id, (pages.get(id) ?? 0) + 1);
        allotted.set(search.id, pages);
      }
    }
  }
  return allotted;
}

/** The requests the next run would send, for the budget. */
export async function agentSlots(): Promise<JobSource[]> {
  const [searches, config] = await Promise.all([listAgentSearches(), loadJobSearchConfig()]);
  return planSlots(agentPlan(searches, config));
}

async function setupProblemFor(searches: readonly SavedAgentSearch[], config: JobSearchConfig): Promise<string | null> {
  const searchProblem = agentSearchSetupProblem(searches);
  if (searchProblem) return searchProblem;
  // Scoring is what a run does; drafts ask the AI provider when there are any.
  const scoring = await scoringProblem();
  if (scoring) return scoring;
  const enabled = enabledPortals(config);
  if (enabled.length === 0) return "Switch on a portal in Settings → Job search first.";
  // It searches on its own, which the BA's terms forbid most clearly (#223).
  const allowed = enabled.filter((id) => id !== "ARBEITSAGENTUR");
  if (allowed.length === 0) return "The job agent doesn't search the Bundesagentur für Arbeit. Switch on JSearch, Adzuna or FreeHire in Settings → Job search for it.";
  if (agentPortals(config).length === 0) return portalProblem(config, allowed[0]);
  const plan = agentPlan(searches, config);
  if (planSlots(plan).length === 0) {
    const countries = [...new Set(plan.map((entry) => countryName(entry.search.query.country)))].join(", ");
    return `None of the portals switched on for the job agent lists jobs in ${countries}. Switch on one that does in Settings → Job search.`;
  }
  // (Xperia fork) Said here, so it shows in Settings, rather than as a run that fails every 15 minutes.
  if (planSlots(plan).length > AGENT_MAX_SLOTS_PER_RUN) {
    return `The job agent can send at most ${AGENT_MAX_SLOTS_PER_RUN} requests a run, and its searches and portals need ${planSlots(plan).length}. Switch off a search or some portals in Settings → Job search.`;
  }
  return null;
}

/** (Xperia fork) Skips that asking again this week won't change: what the employer's site or the text said. */
const ASKED_LATELY: SkipReason[] = ["closed", "no-text", "duplicate"];
const WEEK_MS = 7 * 86_400_000;

/** The postings from a page that are new to the agent: not saved, dismissed, applied for or in the Archive, and not a candidate already. */
async function newPostings(postings: readonly FoundPosting[], now: Date): Promise<FoundPosting[]> {
  const states = await postingStates(postings);
  const unseen = postings.filter((posting) => {
    const state = states.get(postingKey(posting));
    return !state?.saved && !state?.dismissed && !state?.applicationId && !state?.archived;
  });
  const keys = unseen.map(agentDedupeKey);
  // A posting a run skipped (E32-5) isn't seen yet: a later run can still score it.
  const known = await inBatches(unseen, (batch) =>
    prisma.agentCandidate.findMany({
      where: { AND: [{ OR: [{ skipReason: null }, { skipReason: { in: ASKED_LATELY }, updatedAt: { gte: new Date(now.getTime() - WEEK_MS) } }] }], OR: [...batch.map(({ source, externalId }) => ({ source, externalId })), { dedupeKey: { in: batch.map(agentDedupeKey) } }] },
      select: { source: true, externalId: true, dedupeKey: true, skipReason: true },
    }),
  );
  // (Xperia fork) A copy with no text says nothing of the same job's other copies, which may have one.
  const seen = new Set(known.flatMap((candidate) => [postingKey(candidate), ...(candidate.skipReason === "no-text" ? [] : [candidate.dedupeKey])]));
  // The same job twice in one page counts once too.
  return unseen.filter((posting, index) => {
    const fresh = !seen.has(postingKey(posting)) && !seen.has(keys[index]);
    if (fresh) seen.add(keys[index]);
    return fresh;
  });
}

const newestFirst = (a: FoundPosting, b: FoundPosting) => (b.postedAt ? Date.parse(b.postedAt) : 0) - (a.postedAt ? Date.parse(a.postedAt) : 0);

/**
 * Where and at what level each profile works, with the shared city and
 * country, for leaving out what it can't take (audit §3).
 */
async function fitProfiles(): Promise<Map<string, FitProfile>> {
  const [profiles, fields] = await Promise.all([listProfiles(), prisma.profileField.findMany({ where: { key: { in: ["city", "country"] } } })]);
  const field = (key: string) => fields.find((row) => row.key === key)?.value.trim() ?? "";
  const fit = new Map<string, FitProfile>();
  for (const { id } of profiles) {
    const [levels, { workplace }] = await Promise.all([loadProfileLevels(id), loadProfileWorkplace(id)]);
    fit.set(id, { levels, workplace, city: field("city"), country: countryCodeFor(field("country")) });
  }
  return fit;
}

/**
 * Leaves out of each search's new postings those its profile, or every one
 * of its profiles, can't take (audit §3), and keeps them as skips saying
 * why; one another search keeps isn't skipped. Gives how many were left out.
 */
async function leaveOutMisfits(searches: readonly SavedAgentSearch[], freshPages: FoundPosting[][], results: AgentSearchRun[], fit: ReadonlyMap<string, FitProfile>): Promise<number> {
  const all = [...fit.keys()];
  const kept = new Set<string>();
  const left = new Map<string, { posting: FoundPosting; reason: FitSkip }>();
  for (let index = 0; index < freshPages.length; index++) {
    const search = searches[index];
    const targets = (search.allProfiles ? all : [await profileIdOr(search.profileId)]).flatMap((id) => fit.get(id) ?? []);
    freshPages[index] = freshPages[index].filter((posting) => {
      const reason = misfit(posting, targets, search.query);
      if (reason === null) {
        kept.add(postingKey(posting));
        return true;
      }
      if (!left.has(postingKey(posting))) left.set(postingKey(posting), { posting, reason });
      return false;
    });
    results[index].fresh = freshPages[index].length;
  }
  const skipped = [...left.values()].filter(({ posting }) => !kept.has(postingKey(posting)));
  for (const reason of new Set(skipped.map((entry) => entry.reason))) {
    await skipCandidates(
      skipped.filter((entry) => entry.reason === reason).map((entry) => entry.posting),
      reason,
    );
  }
  return skipped.length;
}

/**
 * One run: each enabled search's first page, and for a search of recent
 * postings the next ones while the budget has room, then round-robin newest
 * new postings within each search, up to agentMaxScores. Each is kept as a
 * candidate, so it doesn't come back; one below agentMinScore stays out of
 * the queue. With auto-draft on, the best of them get a draft each, up to
 * agentMaxDrafts, each its own job. A scheduled run does nothing while the
 * agent is off. (Xperia fork) A `backlog` run looks for older postings that
 * are still open too, with the same requests: one asked for, or the
 * scheduled one on the day Settings chose.
 */
export async function runAgentScan({ manual, backlog = false }: { manual: boolean; backlog?: boolean }, context: JobContext, now = new Date()): Promise<AgentScanResult> {
  const startedAt = Date.now();
  const requestNow = () => new Date(now.getTime() + Date.now() - startedAt);
  const result = await withAgentScanLock(async (signal) => {
    await reconcileInterruptedRuns();
    return scan({ manual, backlog }, { ...context, signal: AbortSignal.any([context.signal, signal]) }, now, requestNow);
  });
  if (!result) return stopped("An agent scan is already running.");
  if (!context.signal.aborted) await askAboutSkills();
  return result;
}

/** (Xperia fork) After a run, the skills postings keep asking for that a searched profile doesn't mention, without AI. Its failure never costs the run. */
async function askAboutSkills(): Promise<void> {
  try {
    const ids = new Set<string>();
    for (const search of await listAgentSearches()) {
      if (!search.enabled) continue;
      if (search.allProfiles) for (const profile of await listProfiles()) ids.add(profile.id);
      else ids.add(await profileIdOr(search.profileId));
    }
    for (const id of ids) await askAboutRepeatedSkills(id);
  } catch (error) {
    logServerError("agent: questions", error);
  }
}

/** (Xperia fork) The searches as a run asks them: with the profile's other titles for the job, and for a backlog run any date, best match first. */
async function asAsked(searches: readonly SavedAgentSearch[], backlog: boolean): Promise<{ searches: SavedAgentSearch[]; roles: string[] }> {
  const profiles = await prisma.profile.findMany({ select: { id: true, targetRoles: true } });
  const rolesOf = async (search: SavedAgentSearch) => {
    const id = search.allProfiles ? null : await profileIdOr(search.profileId);
    return profiles.filter((profile) => id === null || profile.id === id).flatMap((profile) => targetRolesSchema.parse(profile.targetRoles));
  };
  const asked = await Promise.all(
    searches.map(async (search) => {
      const roles = search.enabled ? await rolesOf(search) : [];
      const same = search.query.keywords.trim().toLowerCase();
      const also = [...new Map(roles.filter((role) => role.length <= 100 && role.toLowerCase() !== same).map((role) => [role.toLowerCase(), role])).values()].slice(0, 8);
      const query: SearchQuery = { ...search.query, ...(also.length > 0 ? { alsoKeywords: also } : {}), ...(backlog ? { postedWithin: "any" as const, sort: "relevance" as const } : {}) };
      return { search: { ...search, query }, roles: search.enabled ? [search.query.keywords, ...roles] : [] };
    }),
  );
  return { searches: asked.map((entry) => entry.search), roles: [...new Set(asked.flatMap((entry) => entry.roles))] };
}

/** The day of the week in a time zone: 0 for Sunday, as agentBacklogDay has it. */
const weekdayOf = (moment: Date, timeZone: string) => String(new Date(`${dayOf(moment, timeZone)}T00:00:00Z`).getUTCDay());

async function scan(asked: { manual: boolean; backlog: boolean }, context: JobContext, now: Date, requestNow: () => Date): Promise<AgentScanResult> {
  const { manual } = asked;
  const settings = await loadSettings();
  if (!settings.agentEnabled && !manual) return stopped("The job agent is off.");
  // Two scheduler checks can queue work before either starts (and the local
  // AI runner may serialize those jobs). Recheck the day under scan ownership.
  if (!manual) {
    const timeZone = await lastKnownTimeZone();
    if (settings.agentRuns.some((run) => dayOf(new Date(run.at), timeZone) === dayOf(now, timeZone))) return stopped("The agent already ran today.");
  }
  // Validate and execute one configuration snapshot. Concurrent source/key
  // edits apply to the next run, not to slots already admitted for this one.
  const [allSearches, config] = await Promise.all([listAgentSearches(), loadJobSearchConfig()]);
  const setup = await setupProblemFor(allSearches, config);
  if (setup) return stopped(setup);
  const backlog = asked.backlog || (!manual && settings.agentBacklogDay !== "off" && settings.agentBacklogDay === weekdayOf(now, await lastKnownTimeZone()));
  const widened = await asAsked(allSearches, backlog);
  const plan = agentPlan(widened.searches, config);
  const searches = plan.map((entry) => entry.search);
  const allowed = enabledPortals(config).filter((id) => id !== "ARBEITSAGENTUR");
  // Pages after the first (audit §3), for searches of recent postings, as far as the budget has room.
  const run = await reserveRun(now, manual, planSlots(plan), await lastKnownTimeZone(), morePagesWanted(plan, backlog));
  if (typeof run === "string") return stopped(run);
  const results: AgentSearchRun[] = [];
  const pages: FoundPosting[][] = [];
  let slot = 0;
  const base = planSlots(plan).length;
  const granted = (run.sourceRequestPortals ?? []).slice(base);
  const allotted = allotPages(plan, granted, backlog);
  /** Each portal's slots for pages after the first, not sent yet. */
  const spare = new Map<string, number[]>();
  granted.forEach((portal, index) => spare.set(portal, [...(spare.get(portal) ?? []), base + index]));
  try {
    for (const { search, portals } of plan) {
      if (context.signal.aborted) break;
      await context.step(searches.length === 1 ? "Searching for new postings" : `Searching ${search.name}`);
      if (context.signal.aborted) break;
      // Kept as a search, so what it finds is in Positions, "Found by the agent · <name>" (E22-8).
      const country = countryName(search.query.country);
      const skipped = (id: JobSource, message: string): SearchPortal => ({ id, status: "skipped", found: 0, next: null, message });
      const asked: SearchPortal[] = [
        ...portals.map((id): SearchPortal => ({ id, status: "waiting", found: 0, next: null, message: null })),
        ...allowed.filter((id) => !portals.includes(id)).map((id) => skipped(id, sourceCovers(id, search.query.country) ? (portalProblem(config, id) ?? "") : `${sourceInfo(id).name} doesn't cover ${country}.`)),
      ];
      // Newest first unless the search says otherwise (audit §3).
      const query: SearchQuery = { ...search.query, sort: search.query.sort ?? "date" };
      const kept = await prisma.postingSearch.create({ data: { query, portals: asked, found: 0, agentSearchId: search.id, agentSearchName: search.name }, select: { id: true } });
      // Each request counts before it's sent, failed ones too; the first page, the portals four at a time.
      for (let index = 0; index < portals.length; index++) await recordSourceRequest(run, slot++, requestNow());
      if (portals.length > 0) await runPortals(kept.id, portals, { signal: context.signal });
      // Then the pages allotted to it, from the portals that answered and have one more.
      for (let page = 1; page < AGENT_MAX_PAGES_PER_SEARCH && !context.signal.aborted; page++) {
        const states = portalsOf((await prisma.postingSearch.findUniqueOrThrow({ where: { id: kept.id }, select: { portals: true } })).portals);
        const more = portals.filter(
          (id) =>
            (allotted.get(search.id)?.get(id) ?? 0) >= page &&
            (spare.get(id)?.length ?? 0) > 0 &&
            states.some((state) => state.id === id && state.status === "done" && state.next),
        );
        if (more.length === 0) break;
        for (const id of more) await recordSourceRequest(run, spare.get(id)!.shift()!, requestNow());
        await runPortals(kept.id, more, { more: true, signal: context.signal });
      }
      const answered = portalsOf((await prisma.postingSearch.findUniqueOrThrow({ where: { id: kept.id }, select: { portals: true } })).portals);
      const postings = await postingsOfSearch(kept.id);
      pages.push(postings);
      const failed = answered.filter((portal) => portals.includes(portal.id as JobSource) && (portal.status === "failed" || portal.status === "skipped"));
      results.push({
        searchId: search.id,
        searchName: search.name,
        found: postings.length,
        fresh: 0,
        error:
          portals.length === 0
            ? `None of the portals the agent uses lists jobs in ${country}.`
            : failed.length > 0
              ? failed.map((portal) => withName(portal.id, portal.message ?? "It didn't answer.")).join(" ")
              : null,
        postingSearchId: kept.id,
        portals: answered.map(({ id, status, found, message }) => ({ id, status, found, message })),
      });
      // Pass one links already-kept, non-dismissed candidates before dedupe
      // removes them from evaluation.
      await attributeAgentCandidates(search, postings);
      await recordRunEnd(run, null, results);
    }
    const freshPages: FoundPosting[][] = [];
    for (let i = 0; i < pages.length; i++) {
      const fresh = await newPostings(pages[i], now);
      freshPages.push(fresh);
      results[i].fresh = fresh.length;
    }
    // Pages it didn't need: never sent, so they don't count.
    await releaseSlots(run, [...spare.values()].flat());
    // Somewhere or at a level the profile can't take (audit §3): skipped before scoring, saying why.
    const fit = await fitProfiles();
    const leftOut = await leaveOutMisfits(searches, freshPages, results, fit);
    // What the user already had in Positions waits under Skipped (E32-5), saying why.
    await skipKnown(pages.flat());
    const ordered = backlog ? byPromise(roundRobinPostings(freshPages), widened.roles) : roundRobinPostings(freshPages);
    // Each posting is scored with the profile of the first search that found it (E24-6), or every profile (E25-5).
    const foundBy = new Map<string, SavedAgentSearch>();
    freshPages.forEach((page, index) => {
      for (const posting of page) if (!foundBy.has(postingKey(posting))) foundBy.set(postingKey(posting), searches[index]);
    });
    const result = await evaluateAgentPostings(ordered, context, settings, { foundBy, searches: allSearches, fit, now });
    result.found = pages.reduce((sum, page) => sum + page.length, 0);
    result.skipped = result.found - result.fresh;
    if (!result.fresh && result.found && !result.scored) result.message = "No new postings this time.";
    if (leftOut > 0) result.message += ` Left out ${leftOut} new ${leftOut === 1 ? "posting" : "postings"} somewhere or at a level the profile doesn't take: see Skipped.`;
    // Pass two links newly created candidates to EVERY matching search,
    // including overlaps whose duplicate posting was never scored separately.
    for (let i = 0; i < pages.length; i++) await attributeAgentCandidates(searches[i], pages[i]);
    const failures = results.filter((search) => search.error);
    if (failures.length) result.message += ` ${failures.map((search) => `${search.searchName}: ${search.error}`).join(" ")}`;
    await recordRunEnd(run, result.message, results);
    // One message per scheduled run (E26-4); Run now and Positions' searches never send one.
    if (!manual && !context.signal.aborted) await emit("agent.run.finished", await runSummary(results, freshPages));
    return result;
  } catch (error) {
    await recordRunEnd(run, "The agent scan was interrupted. Try again.", results);
    throw error;
  }
}

/**
 * What a run's message says (E26-4, N2, N3): how many are new, each
 * search's new ones with its best, the portals that failed and why, and for
 * webhooks every new posting with the portals that found it and its scores
 * per profile. Never a posting's text.
 */
async function runSummary(results: readonly AgentSearchRun[], freshPages: readonly (readonly FoundPosting[])[]): Promise<EventData["agent.run.finished"]> {
  const unique = [...new Map(freshPages.flat().map((posting) => [postingKey(posting), posting])).values()];
  const [states, profiles] = await Promise.all([postingStates(unique), listProfiles()]);
  const profileName = (id: string) => profiles.find((profile) => profile.id === id)?.name ?? "";
  const several = profiles.length > 1;
  const best = (page: readonly FoundPosting[]) =>
    page
      .map((posting) => ({ posting, fit: states.get(postingKey(posting))?.score ?? null }))
      .filter((entry) => entry.fit !== null)
      .map((entry) => ({ ...entry, coverage: coverageOf(entry.fit), at: 0 }))
      .sort(byBestFit)[0];
  const failed = new Map<string, string>();
  for (const search of results) for (const portal of search.portals ?? []) if (portal.status === "failed" && !failed.has(portal.id)) failed.set(portal.id, portal.message ?? "It didn't answer.");
  const ran = results.flatMap((search) => search.postingSearchId ?? []);
  return {
    newCount: unique.length,
    searches: results.map((search, index) => {
      const top = best(freshPages[index] ?? []);
      return {
        name: search.searchName,
        newCount: freshPages[index]?.length ?? 0,
        best: top ? { title: top.posting.title, company: top.posting.company, coverage: top.coverage.total > 0 ? { hit: top.coverage.hit, total: top.coverage.total } : null, profile: several ? profileName(top.fit!.profileId) : "" } : null,
      };
    }),
    failed: [...failed].map(([id, why]) => ({ portal: sourceInfo(id).name, why })),
    postings: unique.map((posting) => {
      const state = states.get(postingKey(posting));
      return {
        title: posting.title,
        company: posting.company,
        place: posting.place,
        url: posting.url,
        portals: (state?.foundOn ?? [{ portal: posting.source, url: posting.url }]).map((entry) => sourceInfo(entry.portal).name),
        scores: (state?.scores ?? []).map((fit) => ({ profile: profileName(fit.profileId), score: fit.score })),
      };
    }),
    // Positions, filtered to the run: its search, or its searches together, best first.
    path: ran.length > 0 ? `/jobs?found=${ran.join(",")}` : "/jobs?found=agent",
  };
}

/** Newest-first within each search; cycle searches, skipping shared identities. */
export function roundRobinPostings(pages: readonly (readonly FoundPosting[])[]): FoundPosting[] {
  const queues = pages.map((page) => page.toSorted(newestFirst));
  const seen = new Set<string>();
  const ordered: FoundPosting[] = [];
  while (queues.some((queue) => queue.length)) {
    for (const queue of queues) {
      while (queue.length) {
        const posting = queue.shift()!;
        const key = agentDedupeKey(posting);
        if (seen.has(key) || seen.has(postingKey(posting))) continue;
        seen.add(key);
        seen.add(postingKey(posting));
        ordered.push(posting);
        break;
      }
    }
  }
  return ordered;
}

/** (Xperia fork) What a search knows about a posting: the profile it's scored with and where it looks. */
type Evaluation = {
  /** The search that found each posting first, by postingKey. */
  foundBy: Map<string, SavedAgentSearch>;
  /** Every search, for the postings an earlier run left for lack of scores. */
  searches: readonly SavedAgentSearch[];
  fit: ReadonlyMap<string, FitProfile>;
  now: Date;
};

/** (Xperia fork) Postings looked at for each score a run may give: most turn out closed, seen before or without a text. */
const LOOKS_PER_SCORE = 3;
/** (Xperia fork) Searches a run makes for the employer's own posting of one with no whole text. */
const MAX_ORIGINALS = 10;
/** (Xperia fork) How long a posting past the scoring limit waits for a run with scores to spare. */
const WAITING_DAYS = 45;

const oddsIn = (fit: PostingFit): number | null => oddsOf(fit.breakdown)?.score ?? null;

/**
 * Evaluate one ordered collection with shared score/draft caps. No searches
 * of the portals. One scored before (Score in Positions) keeps its score and
 * costs nothing; the rest are scored up to agentMaxScores, and those past it
 * stay in the library unscored. (Xperia fork) Each is looked at first
 * (screen.ts): whether it fits, is new, has a text and is still open. What
 * the month's AI budget has no room for waits, and scores left over go to
 * postings earlier runs left waiting.
 */
async function evaluateAgentPostings(postings: readonly FoundPosting[], context: JobContext, settings: SettingsData, { foundBy, searches, fit, now }: Evaluation): Promise<AgentScanResult> {
  const fresh = await newPostings(postings, now);
  const counts = { found: postings.length, fresh: fresh.length, skipped: postings.length - fresh.length, drafted: 0 };
  // The queue's cut-off (E32-2).
  const covers = agentCoversOf(settings);
  const waitingBefore = await waitingForScores(fresh, foundBy, searches, settings.agentMaxScores * LOOKS_PER_SCORE, now);
  if (fresh.length === 0 && waitingBefore.length === 0) return { ...counts, scored: 0, message: postings.length === 0 ? "The search found no postings this time." : "No new postings this time." };
  const everything = [...fresh, ...waitingBefore];
  const profileOf = (posting: FoundPosting): string | null | "all" => {
    const search = foundBy.get(postingKey(posting));
    return search ? (search.allProfiles ? "all" : search.profileId) : null;
  };

  // Scores kept before, per profile (E25-5): they cost nothing again.
  const scoreKey = (posting: Pick<FoundPosting, "source" | "externalId">, profileId: string) => `${postingKey(posting)}|${profileId}`;
  const known = new Map(
    (await inBatches(everything, (batch) => prisma.postingScore.findMany({ where: { OR: batch.map(({ source, externalId }) => ({ source, externalId })) } }))).map((row) => [
      scoreKey(row, row.profileId),
      { data: { score: row.score, reasons: stringsOf(row.reasons), redFlags: stringsOf(row.redFlags), breakdown: breakdownOf(row.breakdown) }, scoredWith: row.scoredWith },
    ]),
  );
  // Each profile, read once: its levels must be chosen before anything is scored with it (E24-3), and nothing guesses them.
  const all = await listProfiles();
  const levelsWait = new Map<string, LevelsProblem | null>();
  for (const { id } of all) levelsWait.set(id, await levelsProblem(id));
  const asked = new Map<string | null, string[]>();
  for (const posting of everything) {
    const wanted = profileOf(posting);
    if (!asked.has(wanted)) asked.set(wanted, wanted === "all" ? all.map((profile) => profile.id) : [await profileIdOr(wanted)]);
  }
  /** The profiles a posting is scored against: those asked for whose levels are chosen. */
  const targetsOf = (posting: FoundPosting) => asked.get(profileOf(posting))!.filter((id) => !levelsWait.get(id));
  const isKnown = (posting: FoundPosting) => targetsOf(posting).every((id) => known.has(scoreKey(posting, id)));
  // The cap counts postings, whatever number of profiles each is scored against (M1c).
  const cap = settings.agentMaxScores;
  const planned = Math.min(cap, everything.filter((posting) => targetsOf(posting).length > 0 && !isKnown(posting)).length);
  await context.step(`Scoring ${planned} ${planned === 1 ? "posting" : "postings"}`);
  const score = await loadPostingScorer();
  const loaded = new Map<string, ScoringProfile>();
  const profileData = async (id: string) => loaded.get(id) ?? loaded.set(id, await loadScoringProfile(id)).get(id)!;
  let scored = 0;
  let queued = 0;
  // (Xperia fork) New scores asked for, postings looked at for them, searches for an employer's own posting, and whether the month's budget for searching ran out.
  let asking = 0;
  let looked = 0;
  let originals = 0;
  let overBudget = false;
  let heldByOdds = 0;
  const recent = await recentPostings(now);
  const evaluated = new Set<FoundPosting>();
  const left = new Map<SkipReason, FoundPosting[]>();
  const kept: string[] = [];
  /** (Xperia fork) Whether the odds reach Settings' minimum; a posting whose odds can't be judged does. */
  const enoughOdds = (odds: number | null) => odds === null || odds >= settings.agentMinOdds;
  // A profile whose postings wait for its levels: the first asked for and left out.
  const blockedId = fresh.flatMap((posting) => (targetsOf(posting).length === 0 ? asked.get(profileOf(posting))! : [])).find((id) => levelsWait.get(id));
  const blocked = blockedId ? levelsWait.get(blockedId)! : null;
  let problem: string | null = blocked ? `${blocked.message} Choose them in Profile → Jobs it's for.` : null;
  for (const candidate of everything) {
    if (context.signal.aborted) break;
    const targets = targetsOf(candidate);
    if (targets.length === 0) continue;
    let posting = candidate;
    try {
      if (!isKnown(posting)) {
        if (asking >= cap || looked >= cap * LOOKS_PER_SCORE || overBudget) continue;
        // Asked as of this moment, not of the run's start: what the run itself has spent counts.
        if (!(await automaticAiBudget("search")).ok) {
          overBudget = true;
          continue;
        }
        const profiles: FitProfile[] = [];
        for (const id of targets) {
          const place = fit.get(id);
          if (place) profiles.push({ ...place, relevantMonths: (await profileData(id)).relevant?.months ?? null });
        }
        const query = foundBy.get(postingKey(posting))?.query ?? { place: "", remoteOnly: false, country: "" };
        // Costs nothing to know, so it isn't one of the looks.
        const reason = misfit(posting, profiles, query);
        if (!reason) looked += 1;
        const lookForOriginal = originals < MAX_ORIGINALS;
        if (!reason && lookForOriginal && needsText(posting)) originals += 1;
        const screened = reason ? { posting, skip: reason } : await screenPosting(posting, { profiles, query, recent, lookForOriginal, signal: context.signal, now });
        if (context.signal.aborted) break;
        if (screened.skip) {
          evaluated.add(candidate);
          left.set(screened.skip, [...(left.get(screened.skip) ?? []), screened.posting]);
          continue;
        }
        posting = screened.posting;
        asking += 1;
      }
      evaluated.add(candidate);
      // Each profile it's scored against; the candidate keeps the best.
      let best: { data: PostingFit; scoredWith: string } | null = null;
      for (const id of targets) {
        const answer = known.get(scoreKey(posting, id)) ?? (await score(posting, await profileData(id), context.signal));
        if (context.signal.aborted) break;
        // Positions shows it too (#208).
        if (!known.has(scoreKey(posting, id))) await saveScore(posting, answer.data, answer.scoredWith, id);
        // The best coverage (E32-2), as Best fit orders it.
        if (!best || byBestFit({ coverage: coverageOf(answer.data), odds: oddsIn(answer.data), at: 0 }, { coverage: coverageOf(best.data), odds: oddsIn(best.data), at: 0 }) < 0) best = answer;
      }
      if (!best) continue;
      const { data } = best;
      // A source/model may finish after cancellation (notably a data wipe).
      // Respect cancellation before writing, but this is not an atomic fence
      // against imports/wipes; that needs the broader background-job lifecycle.
      if (context.signal.aborted) break;
      kept.push((await keepCandidate(posting, data)).id);
      recent.push(recentOf(posting));
      scored += 1;
      if (passes(coverageOf(data), covers)) {
        if (enoughOdds(oddsIn(data))) queued += 1;
        else heldByOdds += 1;
      }
    } catch (error) {
      // Another run kept it first: it's seen either way.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") continue;
      // One posting that fails doesn't stop the rest.
      if (error instanceof AiError) problem = error.message;
      else if (!context.signal.aborted) logServerError("job agent scoring", error);
    }
  }

  // What the scoring limit left out waits under Skipped (E32-5), still new to a later run.
  if (!context.signal.aborted) {
    for (const [reason, skipped] of left) await skipCandidates(skipped, reason);
    await skipCandidates(fresh.filter((posting) => targetsOf(posting).length > 0 && !evaluated.has(posting)), "budget");
  }

  // Auto-draft (#197, off by default): the best of this run's, one job each.
  let drafted = 0;
  if (settings.agentAutoDraft && settings.agentMaxDrafts > 0 && !context.signal.aborted) {
    // Best fit first; one with no requirements is never drafted on its own (decided 17 November).
    const best = (
      await prisma.agentCandidate.findMany({
        where: { id: { in: kept }, status: AgentCandidateStatus.SCORED, skipReason: null, requirements: { gt: 0 } },
        select: { id: true, source: true, externalId: true, covered: true, requirements: true, mustMissing: true, odds: true, createdAt: true },
      })
    )
      .map((candidate) => ({ ...candidate, coverage: candidateCoverage(candidate), at: candidate.createdAt.getTime() }))
      .filter((candidate) => passes(candidate.coverage, covers) && enoughOdds(candidate.odds))
      .sort(byBestFit);
    // (Xperia fork) None for a posting that closed since it was scored.
    const closed = await closedAmong(best);
    // Drafts it prepares on its own say so when they're ready (E26-6).
    for (const candidate of best.filter((entry) => !closed.has(postingKey(entry))).slice(0, settings.agentMaxDrafts)) {
      if (!(await automaticAiBudget("prepare")).ok) break;
      await startJob(agentDraftJob, { candidateId: candidate.id, auto: true }, { key: draftJobKey(candidate.id) });
      drafted += 1;
    }
  }

  const waiting = `${queued} new ${queued === 1 ? "posting is" : "postings are"} waiting for a look.`;
  const screenedOut = [...left.values()].reduce((sum, list) => sum + list.length, 0);
  const message =
    scored === 0
      ? (problem ?? (screenedOut > 0 || overBudget ? "No new posting was worth scoring this time." : "No postings could be scored this time."))
      : queued === 0
        ? `Scored ${scored} new ${scored === 1 ? "posting" : "postings"}; none ${coversLine(covers) ?? "covers enough of the requirements"}${heldByOdds > 0 ? ` with odds of ${settings.agentMinOdds} or more out of 10` : ""}.`
        : drafted > 0
          ? `${waiting} Preparing ${drafted === 1 ? "a draft for the best one" : `drafts for the best ${drafted}`}.`
          : waiting;
  // Some were scored, but a profile's postings wait for its levels (E24-6).
  const waitingFor = scored > 0 && blocked ? ` Postings found for “${blocked.name}” wait until its levels are chosen in Profile → Jobs it's for.` : "";
  const leftWords = screenedOut > 0 ? ` Left out ${screenedOut} before scoring (closed, seen before, without a text or not a fit): see Skipped.` : "";
  const budgetWords = overBudget ? " This month's AI budget for searching is used up for now, so the rest wait under Skipped." : "";
  return { ...counts, scored, drafted, message: message + waitingFor + leftWords + budgetWords };
}

/**
 * (Xperia fork) Postings earlier runs left for lack of scores, the latest
 * first, for a run with scores to spare; each with the search that found it.
 * None when what's new may take every look.
 */
async function waitingForScores(fresh: readonly FoundPosting[], foundBy: Map<string, SavedAgentSearch>, searches: readonly SavedAgentSearch[], looks: number, now: Date): Promise<FoundPosting[]> {
  if (fresh.length >= looks) return [];
  const rows = await prisma.agentCandidate.findMany({
    where: { skipReason: "budget", status: AgentCandidateStatus.SCORED, createdAt: { gte: new Date(now.getTime() - WAITING_DAYS * 86_400_000) } },
    include: { searches: { select: { searchId: true }, orderBy: { createdAt: "asc" } } },
    orderBy: { createdAt: "desc" },
    take: looks,
  });
  const here = new Set(fresh.flatMap((posting) => [postingKey(posting), agentDedupeKey(posting)]));
  const waiting = rows.filter((row) => !here.has(postingKey(row)) && !here.has(row.dedupeKey));
  const states = await postingStates(waiting);
  return waiting.flatMap((row) => {
    const state = states.get(postingKey(row));
    if (state?.dismissed || state?.saved || state?.applicationId || state?.archived) return [];
    const posting = foundFromCandidate(row);
    const search = row.searches.flatMap(({ searchId }) => searches.filter((entry) => entry.id === searchId))[0];
    if (search) foundBy.set(postingKey(posting), search);
    return [posting];
  });
}


/**
 * Keeps a scored posting as a candidate; one a run skipped before (E32-5)
 * becomes that candidate, with its skip gone.
 */
async function keepCandidate(posting: FoundPosting, fit: PostingFit): Promise<{ id: string }> {
  const data = candidateData(posting, fit);
  const skipped = await prisma.agentCandidate.findFirst({
    where: { skipReason: { not: null }, OR: [{ source: posting.source, externalId: posting.externalId }, { dedupeKey: agentDedupeKey(posting) }] },
    select: { id: true },
  });
  if (!skipped) return prisma.agentCandidate.create({ data, select: { id: true } });
  return prisma.agentCandidate.update({ where: { id: skipped.id }, data: { ...data, skipReason: null, status: AgentCandidateStatus.SCORED }, select: { id: true } });
}

/**
 * Keeps postings a run didn't score, with why (E32-5); one it scored before
 * stays as it is. (Xperia fork) One it skipped before gets the new reason.
 */
async function skipCandidates(postings: readonly FoundPosting[], reason: SkipReason): Promise<number> {
  let kept = 0;
  for (const posting of postings) {
    try {
      await prisma.agentCandidate.create({ data: { ...candidateData(posting, { score: 0, reasons: [], redFlags: [] }), skipReason: reason } });
      kept += 1;
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")) throw error;
      // Known already (the same job, or this posting).
      await prisma.agentCandidate.updateMany({
        where: { skipReason: { not: null }, status: AgentCandidateStatus.SCORED, OR: [{ source: posting.source, externalId: posting.externalId }, { dedupeKey: agentDedupeKey(posting) }] },
        data: { skipReason: reason },
      });
    }
  }
  return kept;
}

/** Postings a run found that the user already saved, applied for, archived or dismissed: skipped, saying which (E32-5). */
async function skipKnown(postings: readonly FoundPosting[]): Promise<void> {
  const states = await postingStates(postings);
  const of = (reason: SkipReason) =>
    postings.filter((posting) => {
      const state = states.get(postingKey(posting));
      if (!state) return false;
      return reason === "dismissed" ? state.dismissed : !state.dismissed && (state.saved || state.applicationId !== null || state.archived);
    });
  await skipCandidates(of("dismissed"), "dismissed");
  await skipCandidates(of("known"), "known");
}

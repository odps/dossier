import "server-only";

import { z } from "zod";

import type { Prisma } from "@/generated/prisma/client";
import { companyKey } from "@/lib/dedupe";
import { env } from "@/lib/env";
import { builtInAdapter } from "@/lib/portals/adapters";
import { listEntries } from "@/lib/portals/list-field";
import { fetchHtml } from "@/lib/posting-fetch";
import { prisma } from "@/lib/prisma";
import { inBatches } from "@/lib/query-batches";
import { STARTUPS_USER_AGENT } from "@/lib/startups/http";
import { robotsAllowed } from "@/lib/startups/robots";
import { decodeEntities, htmlToText } from "@/lib/startups/text";

import { atsKey, atsRefFromFreehire, atsRefFromUrl, atsRefOf, atsUrl, isAtsSystem, type AtsRef, type AtsSystem } from "./ats";
import { getPublicJson } from "./ats-http";
import { automaticAccess } from "./automatic-access";
import { loadJobSearchConfig, portalSetup, requestContext } from "./config";
import { JobSearchError } from "./errors";
import { EMPTY_QUERY, postingKey, type FoundPosting } from "./search";
import { signalsOf, type PostingSignals } from "./signals";
import { FREEHIRE_URL } from "./sources";

export { postingSignalsSchema, type PostingSignals } from "./signals";

// (Xperia fork) Whether the employer still lists a posting. In doubt it's
// "unknown": calling an open posting closed is the worst mistake here. It's
// only closed when its own system says it isn't there while the company's
// board answers with other jobs, or when it's gone from a board it was on,
// twice, on two days. Nothing is deleted or dismissed for it.

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
/** Two looks closer than this count as one: a board can be half published for a while. */
const ANOTHER_DAY_MS = 20 * HOUR_MS;
/** A posting FreeHire saw on the employer's site this recently is open, without asking the employer too. */
const SEEN_LATELY_MS = 3 * DAY_MS;

export type OpenCheck = {
  state: "open" | "closed" | "unknown";
  checkedAt: Date;
  atsRef: AtsRef | null;
  signals: PostingSignals;
  /** The whole posting, when the check gave it. */
  text?: string;
};

/** What one look at a posting found. `missing` is a board without it, which alone proves nothing. */
type Look = { state: OpenCheck["state"] | "missing"; how: string; ref: AtsRef; text?: string };

// ─── One posting at a time: Greenhouse and Lever ─────────────────────────────

const greenhouseSchema = z.object({ id: z.number(), content: z.string().nullish() });
const leverSchema = z.object({
  id: z.string(),
  descriptionPlain: z.string().nullish(),
  lists: z.array(z.object({ text: z.string().nullish(), content: z.string().nullish() })).nullish(),
  additionalPlain: z.string().nullish(),
});

/** Greenhouse's HTML comes escaped ("&lt;p&gt;"). */
const unescaped = (html: string) => (/^\s*&lt;/.test(html) ? decodeEntities(html) : html);

const textOrNone = (...parts: (string | null | undefined)[]) => {
  const text = parts.map((part) => part?.trim()).filter(Boolean).join("\n\n").slice(0, 100_000);
  return text ? { text } : {};
};

/** A 404 in the system's own JSON, not a proxy's page. */
const notThere = (answer: Awaited<ReturnType<typeof getPublicJson>>) => answer.status !== null && (answer.status === 404 || answer.status === 410) && answer.json !== null;

async function lookGreenhouse(ref: AtsRef, signal?: AbortSignal): Promise<Look> {
  const how = "greenhouse";
  const board = `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(ref.board)}/jobs`;
  const answer = await getPublicJson(`${board}/${encodeURIComponent(ref.id)}`, { signal });
  if (answer.status === 200) {
    const job = greenhouseSchema.safeParse(answer.json);
    return job.success && String(job.data.id) === ref.id ? { state: "open", how, ref, ...textOrNone(htmlToText(unescaped(job.data.content ?? ""))) } : { state: "unknown", how, ref };
  }
  if (!notThere(answer)) return { state: "unknown", how, ref };
  // A board that doesn't exist answers the same: the posting is gone only if the board is there with other jobs.
  const others = await getPublicJson(board, { signal });
  const jobs = others.status === 200 ? z.object({ jobs: z.array(z.object({ id: z.number() })) }).safeParse(others.json) : null;
  if (!jobs?.success || jobs.data.jobs.length === 0) return { state: "unknown", how, ref };
  return { state: jobs.data.jobs.some((job) => String(job.id) === ref.id) ? "open" : "closed", how, ref };
}

const LEVER_API = { LEVER: "https://api.lever.co/v0/postings", LEVER_EU: "https://api.eu.lever.co/v0/postings" } as const;

async function askLever(system: keyof typeof LEVER_API, ref: AtsRef, signal?: AbortSignal): Promise<Look> {
  const how = "lever";
  const board = `${LEVER_API[system]}/${encodeURIComponent(ref.board)}`;
  const there = { ...ref, system };
  const answer = await getPublicJson(`${board}/${encodeURIComponent(ref.id)}?mode=json`, { signal });
  if (answer.status === 200) {
    const job = leverSchema.safeParse(answer.json);
    if (!job.success || job.data.id.toLowerCase() !== ref.id.toLowerCase()) return { state: "unknown", how, ref };
    const lists = (job.data.lists ?? []).map((list) => [list.text, htmlToText(list.content ?? "")].filter(Boolean).join("\n"));
    return { state: "open", how, ref: there, ...textOrNone(job.data.descriptionPlain, ...lists, job.data.additionalPlain) };
  }
  if (!notThere(answer)) return { state: "unknown", how, ref };
  const others = await getPublicJson(`${board}?mode=json&limit=1`, { signal });
  const jobs = others.status === 200 ? z.array(z.object({ id: z.string() })).safeParse(others.json) : null;
  return { state: jobs?.success && jobs.data.length > 0 ? "closed" : "unknown", how, ref };
}

/** FreeHire says "lever" for both of Lever's addresses, so before a posting counts as gone the other is asked too. */
async function lookLever(ref: AtsRef, signal?: AbortSignal): Promise<Look> {
  const system = ref.system as keyof typeof LEVER_API;
  const look = await askLever(system, ref, signal);
  if (look.state === "open") return look;
  const other = await askLever(system === "LEVER" ? "LEVER_EU" : "LEVER", ref, signal);
  return other.state === "open" ? other : look;
}

// ─── The whole board: the rest ───────────────────────────────────────────────

/** Where each board is read, to look at robots.txt. Ashby's and Gem's documented APIs refuse even that file (401 and 403), so there's nothing to follow there. */
const BOARD_ADDRESSES: Partial<Record<AtsSystem, (board: string) => string>> = {
  GREENHOUSE: (board) => `https://boards-api.greenhouse.io/v1/boards/${board}/jobs`,
  LEVER: (board) => `${LEVER_API.LEVER}/${board}`,
  LEVER_EU: (board) => `${LEVER_API.LEVER_EU}/${board}`,
  WORKABLE: (board) => `https://apply.workable.com/api/v1/widget/accounts/${board}`,
  PERSONIO: (board) => `https://${board}.jobs.personio.de/xml`,
  TEAMTAILOR: (board) => `https://${board}.teamtailor.com/jobs.rss`,
  PINPOINT: (board) => `https://${board}.pinpointhq.com/postings.json`,
  MANATAL: (board) => `https://api.manatal.com/open/v3/career-page/${board}/jobs/`,
};

/** The answers that stop at a hundred jobs: a full one may have left some out. */
const CAPPED_AT_100 = new Set<AtsSystem>(["TEAMTAILOR", "MANATAL"]);

/**
 * A company's board, read whole with its built-in portal and not kept in
 * memory; null when it can't be read. `keywords` keeps only the titles with
 * them.
 */
export async function readBoard(system: AtsSystem, board: string, { keywords = "", signal }: { keywords?: string; signal?: AbortSignal } = {}): Promise<FoundPosting[] | null> {
  // A careers site at the company's own domain isn't asked.
  if (board.includes(".") && (system === "TEAMTAILOR" || system === "PERSONIO" || system === "PINPOINT")) return null;
  const address = BOARD_ADDRESSES[system]?.(encodeURIComponent(board));
  if (address && !(await robotsAllowed(address))) return null;
  try {
    const page = await builtInAdapter(system).search({ ...EMPTY_QUERY, keywords }, { boards: board }, null, { ...requestContext(system), signal, noStore: true });
    return page.postings;
  } catch (error) {
    if (error instanceof JobSearchError) return null;
    throw error;
  }
}

/** The ids on a board, and whether they're all of them. Light, unlike the board: kept a while, so a company's other postings don't download it again. */
type BoardIndex = { at: number; ids: ReadonlySet<string>; whole: boolean };
const boards = new Map<string, BoardIndex>();
const BOARD_TTL_MS = 10 * 60_000;

/** Forgets the boards read, for the tests. */
export const clearBoards = () => boards.clear();

/** A posting's ids as its board may write them: the one in its link, and the portal's own. */
const idsOf = (posting: FoundPosting) => [atsRefFromUrl(posting.url)?.id, posting.externalId].flatMap((id) => (id ? [id.toLowerCase()] : []));

async function lookOnBoard(ref: AtsRef, signal?: AbortSignal): Promise<Look> {
  const how = "board";
  const key = `${ref.system}:${ref.board.toLowerCase()}`;
  const wanted = ref.id.toLowerCase();
  let index = boards.get(key);
  let text: { text?: string } = {};
  if (!index || index.at < Date.now() - BOARD_TTL_MS) {
    const postings = await readBoard(ref.system, ref.board, { signal });
    // An empty board is more likely a broken or moved one than a company that closed every job.
    if (!postings || postings.length === 0) return { state: "unknown", how, ref };
    index = { at: Date.now(), ids: new Set(postings.flatMap(idsOf)), whole: !(CAPPED_AT_100.has(ref.system) && postings.length >= 100) };
    if (boards.size >= 30) boards.delete(boards.keys().next().value!);
    boards.set(key, index);
    text = textOrNone(postings.find((posting) => idsOf(posting).includes(wanted))?.description);
  }
  if (index.ids.has(wanted)) return { state: "open", how, ref, ...text };
  return { state: index.whole ? "missing" : "unknown", how, ref };
}

/** Whether a posting's own page is gone (404 or 410), on the systems whose pages say so. */
async function pageGone(ref: AtsRef): Promise<boolean> {
  const page = await fetchHtml(atsUrl(ref), { allow: automaticAccess, userAgent: STARTUPS_USER_AGENT });
  return !page.ok && (page.status === 404 || page.status === 410);
}

/** Looks for a posting on the employer's system. */
export async function lookAt(ref: AtsRef, signal?: AbortSignal): Promise<Look> {
  if (ref.system === "GREENHOUSE") return lookGreenhouse(ref, signal);
  if (ref.system === "LEVER" || ref.system === "LEVER_EU") return lookLever(ref, signal);
  return lookOnBoard(ref, signal);
}

// ─── FreeHire ────────────────────────────────────────────────────────────────

const freehireSchema = z.object({
  data: z.object({
    source: z.string().nullish(),
    external_id: z.string().nullish(),
    description: z.string().nullish(),
    closed_at: z.string().nullable(),
    last_seen_at: z.string().nullish(),
    reality: z.object({ class: z.string().nullish(), age_days: z.number().nullish(), repost_count: z.number().nullish() }).nullish(),
  }),
});

/** What FreeHire knows about one of its postings; null when it doesn't answer as expected. */
export async function readFreehire(slug: string, signal?: AbortSignal): Promise<{ closed: boolean; seenAt: number | null; ref: AtsRef | null; text?: string; signals: Partial<PostingSignals> } | null> {
  const answer = await getPublicJson(`${env.DOSSIER_FREEHIRE_URL ?? FREEHIRE_URL}/api/v1/jobs/${encodeURIComponent(slug)}`, { signal });
  const parsed = answer.status === 200 ? freehireSchema.safeParse(answer.json) : null;
  if (!parsed?.success) return null;
  const { source, external_id, description, closed_at, last_seen_at, reality } = parsed.data.data;
  const seenAt = last_seen_at ? Date.parse(last_seen_at) : Number.NaN;
  return {
    closed: closed_at !== null,
    seenAt: Number.isNaN(seenAt) ? null : seenAt,
    ref: source && external_id ? atsRefFromFreehire(source, external_id) : null,
    ...textOrNone(htmlToText(description ?? "")),
    signals: {
      ...(reality?.class ? { evergreen: reality.class === "likely-evergreen" } : {}),
      ...(typeof reality?.age_days === "number" ? { ageDays: reality.age_days } : {}),
      ...(typeof reality?.repost_count === "number" ? { reposts: reality.repost_count } : {}),
      ...(Number.isNaN(seenAt) ? {} : { lastSeenAt: new Date(seenAt).toISOString() }),
    },
  };
}

// ─── The check ───────────────────────────────────────────────────────────────

/** "acmecorp" for "Acme Corp S.L." and for the board "acme-corp". */
export const squashedName = (name: string) => companyKey(name.replace(/[-_.]+/g, " ")).replace(/ /g, "");

/** The boards the user listed for a portal in Settings → Job search. */
export async function listedBoards(system: AtsSystem): Promise<string[]> {
  const value = portalSetup(await loadJobSearchConfig(), system)?.fields?.boards ?? "";
  return listEntries(value, 50).entries;
}

/**
 * The reference of a posting from a portal of companies' boards whose link
 * doesn't say whose: the listed board with the company's name, when only one
 * has it. Not on Personio, whose postings may carry another company's name
 * than their board's: the wrong board would miss it and close it.
 */
async function refFromListed(posting: FoundPosting): Promise<AtsRef | null> {
  if (!isAtsSystem(posting.source) || posting.source === "PERSONIO") return null;
  const company = squashedName(posting.company);
  const boards = company ? (await listedBoards(posting.source)).filter((name) => squashedName(name) === company) : [];
  return boards.length === 1 ? { system: posting.source, board: boards[0], id: posting.externalId } : null;
}

/**
 * Whether a posting is still open, asking the employer's hiring system, or
 * FreeHire for one of its own. Give it what's stored of earlier checks
 * (withStored): a board that no longer has it counts only once it's missing
 * on another day too.
 */
export async function checkOpen(
  posting: FoundPosting & { atsRef?: string; signals?: unknown; openCheckedAt?: Date | null },
  { signal, now = new Date() }: { signal?: AbortSignal; now?: Date } = {},
): Promise<OpenCheck> {
  let signals = signalsOf(posting.signals);
  let ref = atsRefOf(posting, posting.atsRef);
  let text: string | undefined;
  const result = (state: OpenCheck["state"], how: string): OpenCheck => ({
    state,
    checkedAt: now,
    atsRef: ref,
    // Open again, it starts over.
    signals: { ...signals, how, ...(state === "open" ? { misses: 0 } : {}) },
    ...(text ? { text } : {}),
  });

  let closedOnFreehire = false;
  let seenAt: number | null = null;
  if (posting.source === "FREEHIRE") {
    const known = await readFreehire(posting.externalId, signal);
    if (known) {
      signals = { ...signals, ...known.signals };
      ref = known.ref ?? ref;
      text = known.text;
      seenAt = known.seenAt;
      closedOnFreehire = known.closed;
      if (!known.closed && seenAt !== null && now.getTime() - seenAt < SEEN_LATELY_MS) return result("open", "freehire");
    }
  }
  ref ??= await refFromListed(posting);

  const look = ref ? await lookAt(ref, signal) : null;
  if (look) {
    ref = look.ref;
    text = look.text ?? text;
    if (look.state === "open") {
      signals = { ...signals, lastSeenAt: now.toISOString() };
      return result("open", look.how);
    }
    if (look.state === "closed") return result("closed", look.how);
  }
  // Its crawler found it gone, and the employer's own system doesn't say otherwise.
  if (closedOnFreehire) return result("closed", "freehire");
  if (!look || look.state !== "missing") return result("unknown", look?.how ?? "none");

  // Gone from its board. A job that's open but never listed there (a private link) is missing too, so only one that was counts.
  const wasListed = posting.source === look.ref.system || signals.lastSeenAt !== undefined;
  if (!wasListed) return result("unknown", "not-listed");
  if (signals.misses >= 2) return result("closed", look.how);
  const anotherDay = posting.openCheckedAt ? now.getTime() - posting.openCheckedAt.getTime() >= ANOTHER_DAY_MS : false;
  if (signals.misses === 0 || !anotherDay) {
    signals = { ...signals, misses: 1 };
    return result("unknown", look.how);
  }
  // Their feeds can leave out a posting without the feed's language; its own page settles it.
  if ((look.ref.system === "PERSONIO" || look.ref.system === "TEAMTAILOR") && !(await pageGone(look.ref))) return result("unknown", look.how);
  signals = { ...signals, misses: 2 };
  return result("closed", look.how);
}

// ─── Kept with the posting ───────────────────────────────────────────────────

/** A posting with what earlier checks kept, for checkOpen, and when a search last found it. */
export async function withStored(posting: FoundPosting): Promise<FoundPosting & { atsRef: string; signals: unknown; openCheckedAt: Date | null; openState: string; lastFoundAt: Date | null }> {
  const row = await prisma.posting.findUnique({
    where: { source_externalId: { source: posting.source, externalId: posting.externalId } },
    select: { atsRef: true, signals: true, openCheckedAt: true, openState: true, lastFoundAt: true },
  });
  return { ...posting, atsRef: row?.atsRef ?? "", signals: row?.signals ?? null, openCheckedAt: row?.openCheckedAt ?? null, openState: row?.openState ?? "", lastFoundAt: row?.lastFoundAt ?? null };
}

/** Adds to a stored posting's signals, keeping the rest. */
export async function addSignals({ source, externalId }: { source: string; externalId: string }, changes: Partial<PostingSignals>): Promise<void> {
  const where = { source_externalId: { source, externalId } };
  const row = await prisma.posting.findUnique({ where, select: { signals: true } });
  if (!row) return;
  await prisma.posting.updateMany({ where: { source, externalId }, data: { signals: { ...signalsOf(row.signals), ...changes } } });
}

/**
 * Keeps what a check found with the posting, when it's stored. One that was
 * closed stays so when a later check couldn't tell; only finding it again
 * reopens it.
 */
export async function saveOpenCheck({ source, externalId }: { source: string; externalId: string }, check: OpenCheck): Promise<void> {
  const row = await prisma.posting.findUnique({ where: { source_externalId: { source, externalId } }, select: { openState: true, closedAt: true, signals: true } });
  if (!row) return;
  const state = check.state === "unknown" && row.openState === "closed" ? "closed" : check.state;
  const data: Prisma.PostingUpdateManyMutationInput = {
    openState: state,
    openCheckedAt: check.checkedAt,
    closedAt: state === "closed" ? (row.closedAt ?? check.checkedAt) : null,
    signals: { ...signalsOf(row.signals), ...check.signals },
    ...(check.atsRef ? { atsRef: atsKey(check.atsRef) } : {}),
  };
  await prisma.posting.updateMany({ where: { source, externalId }, data });
}

/** Which of these postings the employer no longer lists, as last checked, by postingKey. */
export async function closedAmong(refs: readonly { source: string; externalId: string }[]): Promise<Set<string>> {
  const rows = await inBatches(refs, (batch) =>
    prisma.posting.findMany({ where: { openState: "closed", OR: batch.map(({ source, externalId }) => ({ source, externalId })) }, select: { source: true, externalId: true } }),
  );
  return new Set(rows.map(postingKey));
}

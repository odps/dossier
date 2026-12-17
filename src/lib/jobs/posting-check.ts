import "server-only";

import { z } from "zod";

import type { Prisma } from "@/generated/prisma/client";
import { atsRefOf } from "@/lib/job-search/ats";
import { checkOpen, saveOpenCheck } from "@/lib/job-search/open-check";
import { logServerError } from "@/lib/log";
import { foundFromPosting } from "@/lib/postings";
import { prisma } from "@/lib/prisma";
import { inBatches } from "@/lib/query-batches";

import { defineJob, findUnfinishedJobs, startJob, type JobDefinition } from "./runner";

// (Xperia fork) Whether the postings the user cares about are still open:
// saved ones, the agent's queue and drafts, a few at a time, each board
// asked once. It only marks them; nothing is deleted or dismissed.

const DAY_MS = 86_400_000;
const EVERY_MS = 60 * 60 * 1000;
/** Postings checked in a day, whoever asked. */
const MAX_A_DAY = 60;
/** A closed posting is looked at again once a week, in case it's back. */
const CLOSED_AGAIN_MS = 7 * DAY_MS;
/** An unfinished check stops another from starting. */
const POSTING_CHECK_KEY = "posting-check";

/** The postings to check now: never checked first, then the longest ago. */
async function due(limit: number, now: Date): Promise<string[]> {
  const queue = await prisma.agentCandidate.findMany({
    where: { skipReason: null, OR: [{ status: { in: ["SCORED", "DRAFTING"] } }, { status: "DRAFTED", applicationId: { not: null } }] },
    select: { source: true, externalId: true },
  });
  const before = (ms: number) => new Date(now.getTime() - ms);
  const stale: Prisma.PostingWhereInput = {
    dismissedAt: null,
    removedAt: null,
    OR: [{ openCheckedAt: null }, { openState: { not: "closed" }, openCheckedAt: { lt: before(DAY_MS) } }, { openCheckedAt: { lt: before(CLOSED_AGAIN_MS) } }],
  };
  const select = { id: true, openCheckedAt: true } as const;
  const own = await prisma.posting.findMany({ where: { AND: [stale, { OR: [{ savedAt: { not: null }, applicationId: null }, { application: { status: "DRAFT" } }] }] }, select });
  const queued = await inBatches(queue, (batch) => prisma.posting.findMany({ where: { AND: [stale, { OR: batch }] }, select }));
  return [...new Map([...own, ...queued].map((row) => [row.id, row])).values()]
    .toSorted((a, b) => (a.openCheckedAt?.getTime() ?? 0) - (b.openCheckedAt?.getTime() ?? 0))
    .slice(0, limit)
    .map((row) => row.id);
}

/** Checks up to `limit` of the postings due, one at a time, the ones on a board together. */
export async function checkDuePostings(limit: number, { signal, now = new Date() }: { signal?: AbortSignal; now?: Date } = {}): Promise<{ checked: number; closed: number }> {
  const ids = await due(limit, now);
  const places = await prisma.posting.findMany({ where: { id: { in: ids } }, select: { id: true, source: true, externalId: true, url: true, atsRef: true } });
  const board = (row: (typeof places)[number]) => {
    const ref = atsRefOf(row, row.atsRef);
    return ref ? `${ref.system}:${ref.board}` : row.source;
  };
  let checked = 0;
  let closed = 0;
  for (const { id } of places.toSorted((a, b) => board(a).localeCompare(board(b)))) {
    if (signal?.aborted) break;
    const row = await prisma.posting.findUnique({ where: { id } });
    if (!row) continue;
    try {
      const check = await checkOpen({ ...foundFromPosting(row), atsRef: row.atsRef, signals: row.signals, openCheckedAt: row.openCheckedAt }, { signal, now });
      if (signal?.aborted) break;
      await saveOpenCheck(row, check);
      checked += 1;
      if (check.state === "closed") closed += 1;
    } catch (error) {
      // One that fails doesn't stop the rest.
      if (signal?.aborted) break;
      logServerError("posting check", error);
    }
  }
  return { checked, closed };
}

export const postingCheckJob: JobDefinition<{ limit: number }, { checked: number; closed: number }> = defineJob({
  type: "posting-check",
  input: z.object({ limit: z.number().int().min(1).max(MAX_A_DAY) }),
  result: z.object({ checked: z.number().int(), closed: z.number().int() }),
  beside: true,
  run: async ({ limit }, { step, signal }) => {
    await step("Checking which postings are still open");
    return checkDuePostings(limit, { signal });
  },
});

/** Starts a check when there's something due and room left in the day; its job's id. */
export async function startDueCheck(now = new Date()): Promise<string | null> {
  const today = await prisma.posting.count({ where: { openCheckedAt: { gte: new Date(now.getTime() - DAY_MS) } } });
  const limit = MAX_A_DAY - today;
  if (limit <= 0 || (await due(1, now)).length === 0) return null;
  if ((await findUnfinishedJobs(POSTING_CHECK_KEY)).length > 0) return null;
  return startJob(postingCheckJob, { limit }, { key: POSTING_CHECK_KEY });
}

const globalForChecks = globalThis as unknown as { postingCheckTimer?: ReturnType<typeof setInterval> };

/** Looks every hour, once per process (dev reloads keep the timer they have). */
export function startPostingChecks(): void {
  if (globalForChecks.postingCheckTimer) return;
  const check = () => void startDueCheck().catch((error: unknown) => logServerError("posting check", error));
  globalForChecks.postingCheckTimer = setInterval(check, EVERY_MS);
  // Don't keep the process alive just for this.
  globalForChecks.postingCheckTimer.unref?.();
  check();
}

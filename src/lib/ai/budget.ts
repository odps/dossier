import "server-only";

import { dayOf } from "@/lib/calendar-view";
import { zonedTime } from "@/lib/google/slots";
import { prisma } from "@/lib/prisma";
import { SCORER_USAGE } from "@/lib/scoring/scorers";
import { loadSettings } from "@/lib/settings-data";
import { lastKnownTimeZone } from "@/lib/time-zone";

// (Xperia fork) How much AI Dossier may use on its own this month, in euros,
// from AiUsage and the prices in Settings. Only what Dossier starts by itself
// asks; what the user asks for is never held back. AiUsage doesn't say who
// asked, so everything counts as spent, what the user asked for too.

/** `allowedNow` is the part of `limit` the month's days so far allow. All in euros. */
export type AiBudget = { spent: number; limit: number; allowedNow: number; ok: boolean };

/** Scoring and double-checking postings: what a search spends. */
const SEARCH_TASKS = new Set<string>([...SCORER_USAGE.map(({ task }) => task), "verify-fit"]);
const SEARCH_SHARE = 0.6;
/** The month's money comes a day at a time, with these days' worth ahead, so a busy first week can't spend it all. */
const DAYS_AHEAD = 3;
const PER_TOKENS = 1_000_000;

/** The month `now` is in, where the user is: when it started, its day and how many it has. */
function monthOf(now: Date, timeZone: string): { start: Date; day: number; days: number } {
  const [year, month, day] = dayOf(now, timeZone).split("-").map(Number);
  return { start: zonedTime(year, month, 1, 0, 0, timeZone), day, days: new Date(Date.UTC(year, month, 0)).getUTCDate() };
}

/**
 * Whether Dossier may go on by itself, for a search or to prepare an
 * application. "search" may use at most 60 % of the month's budget, so
 * applications always have some left; its figures are then whichever of the
 * two limits leaves less. Tokens a server didn't report count as none.
 */
export async function automaticAiBudget(part: "search" | "prepare", now: Date = new Date()): Promise<AiBudget> {
  const [{ aiMonthlyBudget, aiPriceInput, aiPriceOutput }, timeZone] = await Promise.all([loadSettings(), lastKnownTimeZone()]);
  const { start, day, days } = monthOf(now, timeZone);
  const used = await prisma.aiUsage.groupBy({ by: ["task"], where: { createdAt: { gte: start, lte: now } }, _sum: { inputTokens: true, outputTokens: true } });
  const pace = Math.min(1, (day + DAYS_AHEAD) / days);
  const within = (tasks: typeof used, limit: number): AiBudget => {
    const spent = tasks.reduce((sum, { _sum }) => sum + ((_sum.inputTokens ?? 0) * aiPriceInput + (_sum.outputTokens ?? 0) * aiPriceOutput) / PER_TOKENS, 0);
    return { spent, limit, allowedNow: limit * pace, ok: spent < limit * pace };
  };
  const all = within(used, aiMonthlyBudget);
  if (part === "prepare") return all;
  const searching = within(
    used.filter(({ task }) => SEARCH_TASKS.has(task)),
    aiMonthlyBudget * SEARCH_SHARE,
  );
  const tighter = searching.allowedNow - searching.spent < all.allowedNow - all.spent ? searching : all;
  return { ...tighter, ok: all.ok && searching.ok };
}

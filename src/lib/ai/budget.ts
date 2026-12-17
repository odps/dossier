import "server-only";

/* eslint-disable @typescript-eslint/no-unused-vars -- TODO(F1): stubs, with their final signatures. */

// (Xperia fork) How much AI Dossier may use on its own this month, in US
// dollars, from AiUsage and the prices in Settings. Only what Dossier starts
// by itself asks; what the user asks for is never held back.

/** `allowedNow` is the part of the month's limit its days so far allow. */
export type AiBudget = { spent: number; limit: number; allowedNow: number; ok: boolean };

/** "search" may use at most 60 % of the month's budget, so applications always have some left. */
export async function automaticAiBudget(part: "search" | "prepare", now: Date = new Date()): Promise<AiBudget> {
  return { spent: 0, limit: 0, allowedNow: 0, ok: true };
}

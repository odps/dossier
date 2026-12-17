import "server-only";

/* eslint-disable @typescript-eslint/no-unused-vars -- TODO(F2): stubs, with their final signatures. */

import { z } from "zod";

import type { AtsRef } from "./ats";
import type { FoundPosting } from "./search";

// (Xperia fork) Whether the employer still lists a posting. In doubt it's
// "unknown": calling an open posting closed is the worst mistake here.

/** What checks learnt about a posting (Posting.signals); nothing of the user's. */
export const postingSignalsSchema = z.object({
  /** Checks in a row that didn't find it, each on another day. */
  misses: z.number().int().min(0).default(0),
  how: z.string().max(40).default(""),
  evergreen: z.boolean().optional(),
  ageDays: z.number().optional(),
  reposts: z.number().optional(),
  lastSeenAt: z.string().optional(),
  /** When looking for the employer's own posting found none (original.ts). */
  noOriginalAt: z.string().optional(),
  /** The posting that looks like the same job (maybeSameJob), as postingKey gives it. */
  sameAs: z.string().max(600).optional(),
});
export type PostingSignals = z.infer<typeof postingSignalsSchema>;

export type OpenCheck = {
  state: "open" | "closed" | "unknown";
  checkedAt: Date;
  atsRef: AtsRef | null;
  signals: PostingSignals;
  /** The whole posting, when the check gave it. */
  text?: string;
};

export async function checkOpen(
  posting: FoundPosting & { atsRef?: string; signals?: unknown; openCheckedAt?: Date | null },
  options: { signal?: AbortSignal; now?: Date } = {},
): Promise<OpenCheck> {
  const signals = postingSignalsSchema.safeParse(posting.signals ?? {});
  return { state: "unknown", checkedAt: options.now ?? new Date(), atsRef: null, signals: signals.success ? signals.data : postingSignalsSchema.parse({}) };
}

/** Keeps what a check found with the posting, when it's stored. */
export async function saveOpenCheck(ref: { source: string; externalId: string }, check: OpenCheck): Promise<void> {}

import { z } from "zod";

// (Xperia fork) What checks keep with a posting (Posting.signals), apart from
// the checks themselves, so the library can read it without them.

/** What checks learnt about a posting (Posting.signals); nothing of the user's. */
export const postingSignalsSchema = z.object({
  /** Checks in a row that didn't find it, each on another day. */
  misses: z.number().int().min(0).default(0),
  how: z.string().max(40).default(""),
  evergreen: z.boolean().optional(),
  ageDays: z.number().optional(),
  reposts: z.number().optional(),
  /** When it was last known to be on the employer's site. */
  lastSeenAt: z.string().optional(),
  /** When looking for the employer's own posting found none (original.ts). */
  noOriginalAt: z.string().optional(),
  /** The posting that looks like the same job (maybeSameJob), as postingKey gives it. */
  sameAs: z.string().max(600).optional(),
});
export type PostingSignals = z.infer<typeof postingSignalsSchema>;


/** A posting's signals, read back; none when they don't fit. */
export function signalsOf(value: unknown): PostingSignals {
  const parsed = postingSignalsSchema.safeParse(value ?? {});
  return parsed.success ? parsed.data : { misses: 0, how: "" };
}

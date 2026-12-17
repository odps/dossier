import "server-only";

import { prisma } from "@/lib/prisma";

import { atsKey, atsRefOf, type AtsRef } from "./ats";
import { fullText } from "./find";
import { addSignals, lookAt } from "./open-check";
import { findOriginal } from "./original";
import type { FoundPosting } from "./search";
import { signalsOf } from "./signals";

// (Xperia fork) A posting with its whole text, when the source gave only the
// start of it: from the source, else from the employer's own posting. Kept
// with the posting, so it's looked for once.

/** Sources call some postings whole that are only their start: one shorter than this is looked for. */
const WHOLE_TEXT = 600;
/** Less than this can't be judged: a title, a salary and little else. Fetch's limit too (posting-fetch.ts). */
const USEFUL_TEXT = 200;
/** An employer's posting that wasn't found isn't looked for again this soon. */
const LOOK_AGAIN_MS = 7 * 86_400_000;

/** Whether a posting's text may be only the start of it. */
export const needsText = (posting: Pick<FoundPosting, "complete" | "description">): boolean => !posting.complete || posting.description.trim().length < WHOLE_TEXT;

/** How much there is to judge a posting by. */
export const textOf = (posting: Pick<FoundPosting, "complete" | "description">): "full" | "partial" | "none" =>
  posting.description.trim().length < USEFUL_TEXT ? "none" : posting.complete ? "full" : "partial";

export async function enrichPosting(
  posting: FoundPosting,
  country: string,
  { signal, lookForOriginal = true }: { signal?: AbortSignal; lookForOriginal?: boolean } = {},
): Promise<{ posting: FoundPosting; changed: boolean; text: "full" | "partial" | "none" }> {
  if (!needsText(posting)) return { posting, changed: false, text: "full" };
  const row = await prisma.posting.findUnique({
    where: { source_externalId: { source: posting.source, externalId: posting.externalId } },
    select: { atsRef: true, signals: true, dismissedAt: true, removedAt: true },
  });

  let best = posting;
  const take = (text: string | null | undefined) => {
    const whole = text?.trim().slice(0, 100_000) ?? "";
    if (whole.length > best.description.trim().length) best = { ...best, description: whole, complete: true };
  };
  // Asked even when the source calls it whole: some have more at another address.
  take(await fullText({ ...posting, complete: false }));

  // Then the employer's own: where its link or an earlier look says it is, or looked for.
  let ref: AtsRef | null = null;
  if (needsText(best) && !signal?.aborted) {
    const known = atsRefOf(posting, row?.atsRef);
    if (known) take((await lookAt(known, signal)).text);
  }
  const lastLook = signalsOf(row?.signals).noOriginalAt;
  if (needsText(best) && lookForOriginal && !signal?.aborted && !(lastLook && Date.now() - Date.parse(lastLook) < LOOK_AGAIN_MS)) {
    const original = await findOriginal(posting, country, { signal });
    if (original) {
      take(original.text);
      ref = original.ref;
      // It was listed there: checkOpen can tell when it's gone.
      if (ref) await addSignals(posting, { lastSeenAt: new Date().toISOString() });
    } else if (!signal?.aborted) await addSignals(posting, { noOriginalAt: new Date().toISOString() });
  }

  const changed = best !== posting;
  // A dismissed or removed posting is trimmed on purpose.
  if (row && !row.dismissedAt && !row.removedAt && !signal?.aborted && (changed || ref)) {
    await prisma.posting.updateMany({
      where: { source: posting.source, externalId: posting.externalId },
      data: { ...(changed ? { description: best.description, complete: best.complete } : {}), ...(ref ? { atsRef: atsKey(ref) } : {}) },
    });
  }
  return { posting: best, changed, text: textOf(best) };
}

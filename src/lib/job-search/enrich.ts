import "server-only";

/* eslint-disable @typescript-eslint/no-unused-vars -- TODO(F2): stubs, with their final signatures. */

import type { FoundPosting } from "./search";

// (Xperia fork) A posting with its whole text, when the source gave only the
// start of it: from the source, else from the employer's own posting.

export async function enrichPosting(
  posting: FoundPosting,
  country: string,
  options?: { signal?: AbortSignal; lookForOriginal?: boolean },
): Promise<{ posting: FoundPosting; changed: boolean; text: "full" | "partial" | "none" }> {
  return { posting, changed: false, text: posting.description.trim() === "" ? "none" : posting.complete ? "full" : "partial" };
}

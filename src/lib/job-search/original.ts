import "server-only";

/* eslint-disable @typescript-eslint/no-unused-vars -- TODO(F2): stubs, with their final signatures. */

import type { AtsRef } from "./ats";
import type { FoundPosting } from "./search";

// (Xperia fork) The employer's own posting for one found on a job site,
// looked for without AI; only its title and company leave Dossier.

export async function findOriginal(posting: FoundPosting, country: string, options?: { signal?: AbortSignal }): Promise<{ ref: AtsRef | null; text: string } | null> {
  return null;
}

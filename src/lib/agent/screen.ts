import "server-only";

/* eslint-disable @typescript-eslint/no-unused-vars -- TODO(F2): stubs, with their final signatures. */

import type { FoundPosting, SearchQuery } from "@/lib/job-search/search";

import type { SkipReason } from "./candidates";
import type { FitProfile } from "./fit-filter";

// (Xperia fork) What a run finds out about a posting before it spends AI on
// it: whether it fits where and at what level the profile works, is a job
// already seen, has a text to judge and is still open. Asks no AI.

/** A posting from the last 60 days, to compare with. Its description is read only when the title matches. */
export type RecentPosting = { key: string; title: string; place: string; company: string; remote: boolean | null; url: string };

/** The posting, with its whole text when it was found, and why it isn't worth scoring, if so. */
export type Screened = { posting: FoundPosting; skip?: undefined } | { posting: FoundPosting; skip: SkipReason };

export async function screenPosting(
  posting: FoundPosting,
  context: {
    profiles: readonly FitProfile[];
    query: Pick<SearchQuery, "place" | "remoteOnly" | "country">;
    recent: readonly RecentPosting[];
    lookForOriginal: boolean;
    signal: AbortSignal;
    now: Date;
  },
): Promise<Screened> {
  return { posting };
}

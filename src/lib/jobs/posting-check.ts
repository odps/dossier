import "server-only";

import { z } from "zod";

import { defineJob, type JobDefinition } from "./runner";

// (Xperia fork) Whether the postings the user cares about are still open:
// saved ones, the agent's queue and drafts, a few at a time, each board
// asked once. It only marks them; nothing is deleted or dismissed.

export const postingCheckJob: JobDefinition<{ limit: number }, { checked: number; closed: number }> = defineJob({
  type: "posting-check",
  input: z.object({ limit: z.number().int().min(1).max(60) }),
  result: z.object({ checked: z.number().int(), closed: z.number().int() }),
  beside: true,
  // TODO(F2): checkOpen for each.
  run: async () => ({ checked: 0, closed: 0 }),
});

/** Starts the hourly timer, once per process. TODO(F2): it doesn't start anything yet. */
export function startPostingChecks(): void {}

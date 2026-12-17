import "server-only";

/* eslint-disable @typescript-eslint/no-unused-vars -- TODO(F6): stubs, with their final signatures. */

import { z } from "zod";

import { defineJob, type JobDefinition } from "@/lib/jobs/runner";

import { PREPARATION_STAGES, type PreparationStage } from "./types";

// (Xperia fork) Makes a written application ready to validate: is it still
// open, the review of its documents, the form's questions and their answers.
// It never sends anything, and never changes the application's status.

/** The key of an application's job, so a second click finds the one under way. */
export const prepareApplicationKey = (applicationId: string) => `ready:${applicationId}`;

export const prepareApplicationJob: JobDefinition<{ applicationId: string; auto: boolean }, { applicationId: string; stage: PreparationStage }> = defineJob({
  type: "prepare-application",
  input: z.object({
    applicationId: z.string().min(1),
    /** Started by Dossier, not by the user: the month's budget holds it back. */
    auto: z.boolean(),
  }),
  result: z.object({ applicationId: z.string(), stage: z.enum(PREPARATION_STAGES) }),
  run: async () => {
    throw new Error("prepare-application: not implemented");
  },
});

/** Starts it unless one is under way; with auto, only when Settings say so and the budget has room. Gives the job, or null when none started. */
export async function startPreparing(applicationId: string, options: { auto: boolean }): Promise<string | null> {
  return null;
}

/** Puts back the ones a restart left half-done; gives how many. */
export async function resetInterruptedPreparations(): Promise<number> {
  return 0;
}

"use server";

import { z } from "zod";

import { action, ActionError } from "@/lib/action";

import { resolveQuestion } from "./resolve";
import { ANSWER_LEVELS } from "./types";

// (Xperia fork) Answering and dismissing the questions for the user.

const id = z.string().min(1).max(64);

/** The user's answer; see resolveQuestion. */
export const answerDoubt = action(
  z.object({
    id,
    level: z.enum(ANSWER_LEVELS),
    text: z.string().trim().max(4000),
    factText: z.string().trim().min(1).max(1000).nullable(),
    saveAs: z.enum(["profile", "application"]).nullable(),
    addSkill: z.boolean(),
  }),
  async (input): Promise<null> => {
    await resolveQuestion(input);
    return null;
  },
);

/** "Don't ask me this": its text is deleted, and its key stays, so it isn't asked again. */
export const dismissDoubt = action(z.object({ id }), async (): Promise<null> => {
  // TODO(F4)
  throw new ActionError("That isn't available yet.");
});

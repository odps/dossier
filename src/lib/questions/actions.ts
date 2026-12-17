"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { action } from "@/lib/action";

import { dismissQuestion, resolveQuestion } from "./resolve";
import { ANSWER_LEVELS } from "./types";

// (Xperia fork) Answering and dismissing the questions for the user.

const id = z.string().min(1).max(64);

/** The queue, the menu's count and the application's documents all show what an answer changes. */
const refresh = () => revalidatePath("/", "layout");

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
    refresh();
    return null;
  },
);

/** "Don't ask me this": its text is deleted, and its key stays, so it isn't asked again. */
export const dismissDoubt = action(z.object({ id }), async ({ id }): Promise<null> => {
  await dismissQuestion(id);
  refresh();
  return null;
});

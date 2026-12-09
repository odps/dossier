"use server";

import { z } from "zod";

import { action } from "@/lib/action";
import { savedAnswersSchema } from "@/lib/form-filler/saved";
import { renewBookmarkletKey, saveSavedAnswers } from "@/lib/form-filler/settings";

// (Xperia fork) Form filler's settings: the bookmarklet's key and the saved answers.

/** Makes a new bookmarklet; the old ones stop working. Returns the new key, for the new link. */
export const renewBookmarklet = action(z.object({}), async (_input, { toast }) => {
  const key = await renewBookmarkletKey();
  toast("Made a new bookmarklet. Replace the old one in your bookmarks: it no longer works.");
  return key;
});

export const saveFormAnswers = action(savedAnswersSchema, async (answers, { toast }) => {
  await saveSavedAnswers(answers);
  toast("Saved your answers.");
  return null;
});

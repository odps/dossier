"use server";

import { z } from "zod";

import { action } from "@/lib/action";
import { savedAnswersSchema } from "@/lib/form-filler/saved";
import { renewBookmarkletKey, saveSavedAnswers } from "@/lib/form-filler/settings";
import { saveSettings } from "@/lib/settings-data";

// (Xperia fork) Form filler's settings: the bookmarklet's key, the saved answers and filling after validating.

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

/** Whether a form opened from Ready to validate fills without another click. It's never submitted. */
export const saveFormAutoFill = action(z.object({ formAutoFill: z.enum(["approved", "ask"]) }).strict(), async ({ formAutoFill }) => {
  await saveSettings({ formAutoFill });
  return null;
});

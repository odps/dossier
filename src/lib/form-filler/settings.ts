import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

import { deriveKey } from "@/lib/keys";
import { decryptSecret, encryptSecret, FORM_FILLER_ANSWERS, SecretUnreadable } from "@/lib/secrets";
import { loadSettings, saveSettings } from "@/lib/settings-data";

import { NO_SAVED_ANSWERS, savedAnswersSchema, type SavedAnswers } from "./saved";

// (Xperia fork) The form filler's settings: the key each bookmarklet
// carries, and the answers saved for forms.
//
// The key isn't stored: it's an HMAC of the current generation under a key
// derived from DOSSIER_SECRET, so the database holds nothing that would let
// a page pass for the bookmarklet. "Make a new bookmarklet" raises the
// generation, and the old ones stop working. The key only proves a /fill
// window was opened by the user's own bookmarklet; the window still shows
// which site asks and sends nothing before the user clicks Fill.

/** The current bookmarklet's key, 43 URL-safe characters. */
export function bookmarkletKey(generation: number, secret?: string): string {
  return createHmac("sha256", deriveKey("form-filler-key", secret)).update(`bookmarklet ${generation}`).digest("base64url");
}

export async function currentBookmarkletKey(): Promise<string> {
  return bookmarkletKey((await loadSettings()).formFillerGeneration);
}

/** Whether `key` is the current bookmarklet's, compared in constant time. */
export async function isBookmarkletKey(key: string): Promise<boolean> {
  const expected = Buffer.from(await currentBookmarkletKey());
  const given = Buffer.from(key);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Makes a new key: every bookmarklet made before stops working. */
export async function renewBookmarkletKey(): Promise<string> {
  const { formFillerGeneration } = await loadSettings();
  await saveSettings({ formFillerGeneration: formFillerGeneration + 1 });
  return bookmarkletKey(formFillerGeneration + 1);
}

/** The saved answers; none when there are none, or they can't be read (DOSSIER_SECRET changed). */
export async function loadSavedAnswers(): Promise<SavedAnswers> {
  const { formFillerAnswersEnc } = await loadSettings();
  if (!formFillerAnswersEnc) return NO_SAVED_ANSWERS;
  try {
    return savedAnswersSchema.parse(JSON.parse(decryptSecret(FORM_FILLER_ANSWERS, formFillerAnswersEnc)));
  } catch (error) {
    if (error instanceof SecretUnreadable || error instanceof SyntaxError) return NO_SAVED_ANSWERS;
    throw error;
  }
}

/** Saves the answers, encrypted; all empty removes them. */
export async function saveSavedAnswers(answers: SavedAnswers): Promise<void> {
  const parsed = savedAnswersSchema.parse(answers);
  const empty = Object.values(parsed).every((value) => value === "");
  await saveSettings({ formFillerAnswersEnc: empty ? null : encryptSecret(FORM_FILLER_ANSWERS, JSON.stringify(parsed)) });
}

import "server-only";

/* eslint-disable @typescript-eslint/no-unused-vars -- TODO(F6): stubs, with their final signatures. */

import type { ScannedField } from "./types";

// (Xperia fork) A form's questions before anyone opens it, from the hiring
// systems that publish them; any other form is read in the browser, by the
// bookmarklet.

export type FormSource = { source: "GREENHOUSE"; board: string; jobId: string } | { source: "WORKABLE"; shortcode: string } | { source: "BROWSER" };

export function formSourceOf(input: { postingUrl: string; atsRef: string }): FormSource {
  return { source: "BROWSER" };
}

/** The fields in Greenhouse's answer, or null when it isn't in the shape expected. */
export function fieldsFromGreenhouse(json: unknown): ScannedField[] | null {
  return null;
}

/** The same for Workable's. */
export function fieldsFromWorkable(json: unknown): ScannedField[] | null {
  return null;
}

/** "closed" when the posting is gone; "browser" when its form can only be read there. */
export async function readForm(
  source: FormSource,
  options?: { signal?: AbortSignal },
): Promise<{ state: "ok"; fields: ScannedField[]; url: string } | { state: "closed" } | { state: "browser" }> {
  return { state: "browser" };
}

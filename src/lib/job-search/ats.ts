/* eslint-disable @typescript-eslint/no-unused-vars -- TODO(F2): stubs, with their final signatures. */

import type { FoundPosting } from "./search";

// (Xperia fork) The employer's own posting behind a found one: which hiring
// system it's in, whose board and its id there. Read from links, with no
// request, and kept in Posting.atsRef.

export const ATS_SYSTEMS = ["GREENHOUSE", "LEVER", "LEVER_EU", "ASHBY", "WORKABLE", "PERSONIO", "TEAMTAILOR", "GEM", "PINPOINT", "MANATAL"] as const;
export type AtsSystem = (typeof ATS_SYSTEMS)[number];
export type AtsRef = { system: AtsSystem; board: string; id: string };

/** "GREENHOUSE:acme:123", as Posting.atsRef holds it. */
export function atsKey(ref: AtsRef): string {
  return `${ref.system}:${ref.board}:${ref.id}`;
}

/** The reference a stored key holds, or null when it isn't one. */
export function parseAtsRef(key: string): AtsRef | null {
  return null;
}

/** The reference a posting's link gives, or null when it isn't a known system's. */
export function atsRefFromUrl(url: string): AtsRef | null {
  return null;
}

/** The reference in a FreeHire posting's source and id. */
export function atsRefFromFreehire(source: string, externalId: string): AtsRef | null {
  return null;
}

/** A found posting's reference: the stored one, else from where it was found or its link. */
export function atsRefOf(posting: Pick<FoundPosting, "source" | "externalId" | "url">, stored?: string): AtsRef | null {
  return null;
}

/** The posting's page, for a person; "" when its system has none known. */
export function atsUrl(ref: AtsRef): string {
  return "";
}

/** Where its form is for a person to open; the posting's page when the system has no page of its own for it. */
export function atsFormUrl(ref: AtsRef): string {
  return atsUrl(ref);
}

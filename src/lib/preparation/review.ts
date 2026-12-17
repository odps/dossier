import "server-only";

/* eslint-disable @typescript-eslint/no-unused-vars -- TODO(F4): stubs, with their final signatures. */

// (Xperia fork) Reviews an application's documents once: safe edits are
// made, with their Undo, claims only the user can confirm become questions,
// and the rest is kept encrypted with its preparation.

/** "sent" when it was sent, so it's never touched; "unchanged" when these texts were reviewed already; "nothing" without documents. */
export async function reviewDocuments(applicationId: string, options: { signal: AbortSignal; force?: boolean }): Promise<"reviewed" | "unchanged" | "sent" | "nothing"> {
  return "nothing";
}

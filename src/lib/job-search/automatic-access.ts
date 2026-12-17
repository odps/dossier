import "server-only";

/* eslint-disable @typescript-eslint/no-unused-vars -- TODO(F2): stubs, with their final signatures. */

// (Xperia fork) What Dossier may open on its own. Sites whose terms forbid
// automated access (LinkedIn, Indeed, InfoJobs, Glassdoor…) are never
// opened: their postings come from alert emails or are pasted.

/** Whether the address is on a site Dossier never opens. */
export function forbiddenHost(url: string): boolean {
  return false;
}

/** Null when Dossier may open it on its own; else why not. */
export async function automaticAccess(url: string): Promise<string | null> {
  // Closed until the list and robots.txt are checked: nothing calls it yet.
  return "Dossier can't tell yet whether it may open this site on its own.";
}

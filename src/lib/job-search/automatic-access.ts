import "server-only";

import { robotsAllowed } from "@/lib/startups/robots";

import { neverOpened } from "./never-opened";

export { forbiddenHost, neverOpened } from "./never-opened";

// (Xperia fork) What Dossier may open on its own. Sites whose terms forbid
// automated access (LinkedIn, Indeed, InfoJobs, Glassdoor…) are never
// opened: their postings come from alert emails or are pasted. Anywhere
// else, the site's robots.txt decides. posting-fetch.ts asks this about an
// address and everything it redirects to (`allow`).

/** Null when Dossier may open it on its own; else why not. */
export async function automaticAccess(url: string): Promise<string | null> {
  const never = neverOpened(url);
  if (never) return never;
  if (!URL.canParse(url)) return "That link doesn't look like a web address.";
  return (await robotsAllowed(url)) ? null : "That site's robots.txt doesn't let Dossier open it on its own.";
}

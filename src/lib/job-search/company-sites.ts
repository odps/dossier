import { companyKey, isBoardLink } from "@/lib/dedupe";
import { entryOf } from "@/lib/portals/list-field";

import type { FoundPosting } from "./search";

// Companies' own career sites (audit §3, tricks 4 and 5). Applying on the
// employer's applicant system rather than through an aggregator's Easy
// Apply is read sooner, and many jobs are only there. Nothing here scrapes:
// it builds links from what the portals already gave, and a Google search
// the user opens themselves. Client-safe.

/** The portals that read companies' own boards, and where each board is on the web. */
export const ATS_BOARDS = {
  GREENHOUSE: (board: string) => `https://job-boards.greenhouse.io/${encodeURIComponent(board)}`,
  LEVER: (board: string) => `https://jobs.lever.co/${encodeURIComponent(board)}`,
  LEVER_EU: (board: string) => `https://jobs.eu.lever.co/${encodeURIComponent(board)}`,
  ASHBY: (board: string) => `https://jobs.ashbyhq.com/${encodeURIComponent(board)}`,
} as const satisfies Record<string, (board: string) => string>;
export type AtsPortal = keyof typeof ATS_BOARDS;

/** A company's board the user listed in Settings → Job search, on one of those portals. */
export type KnownBoard = { portal: AtsPortal; board: string };

/** Each board named in a list field's value (one a line, names or links). */
export function boardsIn(portal: AtsPortal, value: string): KnownBoard[] {
  return value
    .split(/[\n,]/)
    .map(entryOf)
    .filter(Boolean)
    .map((board) => ({ portal, board }));
}

/** Hosts of applicant systems: a link to one of these is the employer's own application form. */
const ATS_HOSTS = [
  "greenhouse.io",
  "lever.co",
  "ashbyhq.com",
  "workable.com",
  "smartrecruiters.com",
  "personio.de",
  "personio.com",
  "recruitee.com",
  "teamtailor.com",
  "bamboohr.com",
  "myworkdayjobs.com",
  "successfactors.com",
  "successfactors.eu",
  "icims.com",
  "taleo.net",
  "jobvite.com",
  "breezy.hr",
  "factorialhr.com",
  "join.com",
];

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return "";
  }
}

/** Whether a link goes to an applicant system (Greenhouse, Lever, Ashby, Workday, …). */
export const isAtsLink = (url: string): boolean => {
  const host = hostOf(url);
  return host !== "" && ATS_HOSTS.some((ats) => host === ats || host.endsWith(`.${ats}`));
};

/** The portals that gather other sites' postings: what they found is often an Easy Apply elsewhere. */
const AGGREGATORS = new Set(["JSEARCH", "ADZUNA", "INFOJOBS"]);

/** Whether a posting reached Dossier through an aggregator (LinkedIn or Indeed through JSearch, Adzuna, …). */
export function fromAggregator(posting: Pick<FoundPosting, "source" | "via" | "url">): boolean {
  return AGGREGATORS.has(posting.source) || posting.via.trim() !== "" || (posting.url !== "" && isBoardLink(posting.url));
}

/** Aggregators' own sites, which isBoardLink doesn't know by name. */
const AGGREGATOR_HOSTS = ["infojobs.net", "tecnoempleo.com", "infoempleo.com", "jobatus.es", "trabajos.com", "jobtoday.com"];

/** "acmecorp" for "Acme Corp S.L." and for the board "acme-corp": names compared without spaces or dashes. */
const squashed = (name: string) => companyKey(name.replace(/[-_.]+/g, " ")).replace(/ /g, "");

/**
 * Where to apply on the company's own site, for a posting from an
 * aggregator: a link the portals gave that goes to the employer (its
 * applicant system first), else the company's board the user listed on
 * Greenhouse, Lever or Ashby; null when there's none, or when the posting is
 * from the company's site already.
 */
export function companySiteLink(
  posting: Pick<FoundPosting, "source" | "via" | "url" | "company">,
  /** The links of the same job on other portals (E22-6). */
  otherLinks: readonly string[],
  boards: readonly KnownBoard[],
): { url: string; why: "ats" | "employer" | "board" } | null {
  if (!fromAggregator(posting)) return null;
  const links = [posting.url, ...otherLinks].filter(Boolean);
  const ats = links.find(isAtsLink);
  if (ats) return { url: ats, why: "ats" };
  // A link of the employer's own (JSearch gives the direct apply link when there is one).
  const employer = links.find((link) => !isBoardLink(link) && !AGGREGATOR_HOSTS.some((host) => hostOf(link).endsWith(host)));
  if (employer) return { url: employer, why: "employer" };
  const company = squashed(posting.company);
  const board = company ? boards.find((entry) => squashed(entry.board) === company) : undefined;
  return board ? { url: ATS_BOARDS[board.portal](board.board), why: "board" } : null;
}

/**
 * A Google search for the same job on companies' boards (audit §3, trick 5):
 * the user opens it; nothing reads Google's results.
 */
export function companyBoardsSearchUrl({ title, city, countryName }: { title: string; city: string; countryName: string }): string | null {
  const what = title.trim().replace(/"/g, "");
  if (!what) return null;
  const where = [city.trim().replace(/"/g, ""), countryName ? `Remote - ${countryName}` : "", "Remote EU"].filter(Boolean).map((place) => `"${place}"`);
  const sites = ["boards.greenhouse.io", "job-boards.greenhouse.io", "jobs.lever.co", "jobs.ashbyhq.com"].map((site) => `site:${site}`).join(" OR ");
  return `https://www.google.com/search?q=${encodeURIComponent(`${sites} (${where.join(" OR ")}) "${what}"`)}`;
}

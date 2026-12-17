import type { FoundPosting } from "./search";

// (Xperia fork) The employer's own posting behind a found one: which hiring
// system it's in, whose board and its id there. Read from links, with no
// request, and kept in Posting.atsRef. Client-safe.

export const ATS_SYSTEMS = ["GREENHOUSE", "LEVER", "LEVER_EU", "ASHBY", "WORKABLE", "PERSONIO", "TEAMTAILOR", "GEM", "PINPOINT", "MANATAL"] as const;
export type AtsSystem = (typeof ATS_SYSTEMS)[number];
/**
 * `board` is the company's name on the system, checked, so it can go into an
 * address; on Teamtailor it may be the whole host of a careers site at its
 * own domain ("careers.acme.com"), which is linked to but never asked.
 */
export type AtsRef = { system: AtsSystem; board: string; id: string };

const BOARD = /^[A-Za-z0-9._-]{1,100}$/;
const UUID = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";

/** What each system's ids look like: anything else isn't a posting's, so no address is made from it. */
const IDS: Record<AtsSystem, RegExp> = {
  GREENHOUSE: /^\d{1,20}$/,
  LEVER: new RegExp(`^${UUID}$`, "i"),
  LEVER_EU: new RegExp(`^${UUID}$`, "i"),
  ASHBY: new RegExp(`^${UUID}$`, "i"),
  WORKABLE: /^[A-Za-z0-9]{4,40}$/,
  PERSONIO: /^\d{1,20}$/,
  TEAMTAILOR: /^\d{1,20}$/,
  GEM: /^[A-Za-z0-9_=-]{4,100}$/,
  // Its links name a posting by a UUID, its JSON (and FreeHire) by a number.
  PINPOINT: new RegExp(`^(?:\\d{1,20}|${UUID})$`, "i"),
  MANATAL: /^[A-Za-z0-9]{4,40}$/,
};

/** A reference whose parts are what they should be, or null. */
function refOf(system: AtsSystem, board: string | undefined | null, id: string | undefined | null): AtsRef | null {
  if (!board || !id || !BOARD.test(board) || /^\.+$/.test(board) || !IDS[system].test(id)) return null;
  return { system, board, id };
}

export const isAtsSystem = (value: string): value is AtsSystem => (ATS_SYSTEMS as readonly string[]).includes(value);

/** "GREENHOUSE:acme:123", as Posting.atsRef holds it. */
export function atsKey(ref: AtsRef): string {
  return `${ref.system}:${ref.board}:${ref.id}`;
}

/** The reference a stored key holds, or null when it isn't one. */
export function parseAtsRef(key: string): AtsRef | null {
  const [system, board, id, ...rest] = key.split(":");
  return rest.length === 0 && isAtsSystem(system) ? refOf(system, board, id) : null;
}

/** A company's name before one of these, as in "acme.teamtailor.com"; a deeper host isn't one. */
function companyOn(host: string, suffix: string): string | null {
  if (!host.endsWith(suffix)) return null;
  const name = host.slice(0, -suffix.length);
  return name && !name.includes(".") && name !== "www" ? name : null;
}

/** The reference a posting's link gives, or null when it isn't a known system's. */
export function atsRefFromUrl(url: string): AtsRef | null {
  let link: URL;
  try {
    link = new URL(url);
  } catch {
    return null;
  }
  if (link.protocol !== "https:" && link.protocol !== "http:") return null;
  const host = link.hostname.toLowerCase().replace(/\.$/, "");
  const path = link.pathname.split("/").filter(Boolean);
  switch (host) {
    case "boards.greenhouse.io":
    case "job-boards.greenhouse.io":
      // Its boards in the EU (job-boards.eu.greenhouse.io) aren't on its public API.
      return path[0] === "embed" ? refOf("GREENHOUSE", link.searchParams.get("for"), link.searchParams.get("token")) : path[1] === "jobs" ? refOf("GREENHOUSE", path[0], path[2]) : null;
    case "jobs.lever.co":
      return refOf("LEVER", path[0], path[1]);
    case "jobs.eu.lever.co":
      return refOf("LEVER_EU", path[0], path[1]);
    case "jobs.ashbyhq.com":
      return refOf("ASHBY", path[0], path[1]);
    case "apply.workable.com":
      // "/j/<code>", its short link, doesn't say whose board.
      return path[1] === "j" ? refOf("WORKABLE", path[0], path[2]) : null;
    case "jobs.gem.com":
      return refOf("GEM", path[0], path[1]);
    case "careers-page.com":
    case "www.careers-page.com":
      return path[1] === "job" ? refOf("MANATAL", path[0], path[2]) : null;
  }
  // Only .de: Dossier reads Personio's feed there, and a company's .com may not be the same one.
  const personio = companyOn(host, ".jobs.personio.de");
  if (personio) return path[0] === "job" ? refOf("PERSONIO", personio, path[1]) : null;
  if (host.endsWith(".teamtailor.com")) {
    // "/jobs/8907147-data-engineer", with the language first on some. One in a region ("acme.na.teamtailor.com") is its whole host.
    const at = path.indexOf("jobs");
    const id = at >= 0 && at <= 1 ? /^(\d+)(?:-|$)/.exec(path[at + 1] ?? "")?.[1] : null;
    return refOf("TEAMTAILOR", companyOn(host, ".teamtailor.com") ?? host, id);
  }
  const pinpoint = companyOn(host, ".pinpointhq.com");
  if (pinpoint) {
    const at = path.indexOf("postings");
    return at >= 0 ? refOf("PINPOINT", pinpoint, path[at + 1]) : null;
  }
  return null;
}

/** FreeHire's names for these systems; it says "lever" for both of Lever's. */
const FREEHIRE_SOURCES: Record<string, AtsSystem> = {
  greenhouse: "GREENHOUSE",
  lever: "LEVER",
  ashby: "ASHBY",
  workable: "WORKABLE",
  personio: "PERSONIO",
  teamtailor: "TEAMTAILOR",
  gem: "GEM",
  pinpoint: "PINPOINT",
  manatal: "MANATAL",
};

/** Whether FreeHire found it on the employer's own system, rather than on another job site. */
export const isFreehireAts = (source: string): boolean => Object.hasOwn(FREEHIRE_SOURCES, source.toLowerCase());

/** The reference in a FreeHire posting's source and id: "ashby" and "acme:<id>", the last ":" first. */
export function atsRefFromFreehire(source: string, externalId: string): AtsRef | null {
  const name = source.toLowerCase();
  const system = isFreehireAts(name) ? FREEHIRE_SOURCES[name] : null;
  const at = externalId.lastIndexOf(":");
  if (!system || at <= 0) return null;
  const board = externalId.slice(0, at);
  const id = externalId.slice(at + 1);
  // Teamtailor's are whole hosts: "acme.teamtailor.com", or the company's own.
  return refOf(system, system === "TEAMTAILOR" ? (companyOn(board.toLowerCase(), ".teamtailor.com") ?? board.toLowerCase()) : board, id);
}

/** A found posting's reference: the stored one, else its link's. */
export function atsRefOf(posting: Pick<FoundPosting, "source" | "externalId" | "url">, stored?: string): AtsRef | null {
  return (stored ? parseAtsRef(stored) : null) ?? atsRefFromUrl(posting.url);
}

/** The careers site a Teamtailor board is at. */
const teamtailorHost = (board: string) => (board.includes(".") ? board : `${board}.teamtailor.com`);

/** The posting's page, for a person; "" when its system has none known. */
export function atsUrl({ system, board, id }: AtsRef): string {
  const name = encodeURIComponent(board);
  const job = encodeURIComponent(id);
  switch (system) {
    case "GREENHOUSE":
      return `https://job-boards.greenhouse.io/${name}/jobs/${job}`;
    case "LEVER":
      return `https://jobs.lever.co/${name}/${job}`;
    case "LEVER_EU":
      return `https://jobs.eu.lever.co/${name}/${job}`;
    case "ASHBY":
      return `https://jobs.ashbyhq.com/${name}/${job}`;
    case "WORKABLE":
      return `https://apply.workable.com/${name}/j/${job}/`;
    case "PERSONIO":
      return `https://${name}.jobs.personio.de/job/${job}`;
    case "TEAMTAILOR":
      return `https://${teamtailorHost(board)}/jobs/${job}`;
    case "GEM":
      return `https://jobs.gem.com/${name}/${job}`;
    case "PINPOINT":
      // Only the id its links use has a page.
      return /^\d+$/.test(id) ? "" : `https://${name}.pinpointhq.com/en/postings/${job}`;
    case "MANATAL":
      return `https://www.careers-page.com/${name}/job/${job}`;
  }
}

/** Where its form is for a person to open; the posting's page when the system has no page of its own for it. */
export function atsFormUrl(ref: AtsRef): string {
  const page = atsUrl(ref);
  if (ref.system === "LEVER" || ref.system === "LEVER_EU") return `${page}/apply`;
  if (ref.system === "ASHBY") return `${page}/application`;
  if (ref.system === "WORKABLE") return `${page}apply/`;
  if (ref.system === "PERSONIO") return `${page}/apply`;
  if (ref.system === "TEAMTAILOR") return `${page}/applications/new`;
  return page;
}

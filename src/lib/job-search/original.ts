import "server-only";

import { companyKey, compatiblePlaces, levelsOf, textOverlap, titleKey, titleWithin } from "@/lib/dedupe";
import { prisma } from "@/lib/prisma";

import { ATS_SYSTEMS, atsRefFromUrl, isFreehireAts, parseAtsRef, type AtsRef } from "./ats";
import { enabledPortals, loadJobSearchConfig } from "./config";
import { askSource } from "./find";
import { listedBoards, lookAt, readBoard, readFreehire, squashedName } from "./open-check";
import { EMPTY_QUERY, type FoundPosting } from "./search";

// (Xperia fork) The employer's own posting for one found on a job site,
// looked for without AI; only its title and company leave Dossier. Taken for
// the same job only with the same company (or the same text), title, level
// and place: another job's text would be judged as this one's.

/** A text shorter than this isn't the whole posting. */
const WHOLE_TEXT = 600;
/** A snippet this long says by itself whether a text is the same posting. */
const SNIPPET = 150;

/** "hotelbeds" and "hotelbedsgroup": one name starts with the other, which is long enough to mean something. */
function sameCompany(a: string, b: string): boolean {
  const [short, long] = [squashedName(a), squashedName(b)].toSorted((x, y) => x.length - y.length);
  return short !== "" && (short === long || (short.length >= 4 && long.startsWith(short)));
}

/** Whether `other` is the same job as the posting, as far as title, level, place, company and text say. */
export function isOriginalOf(posting: FoundPosting, other: Pick<FoundPosting, "title" | "company" | "place" | "description">): boolean {
  const [one, two] = [titleKey(posting.title), titleKey(other.title)];
  if (!one || !two || !titleWithin(one, two) || levelsOf(posting.title) !== levelsOf(other.title) || !compatiblePlaces(posting.place, other.place)) return false;
  const snippet = posting.description.trim();
  const overlap = snippet.length >= SNIPPET && other.description ? textOverlap(snippet, other.description) : null;
  // Enough of its text to compare: that decides, whatever the company is called.
  if (overlap !== null && overlap >= 0.8) return true;
  // A title of one word ("Developer") within a longer one isn't enough to go by.
  if (one !== two && Math.min(one.split(" ").length, two.split(" ").length) < 2) return false;
  return sameCompany(posting.company, other.company) && (overlap === null || overlap >= 0.5);
}

type Original = { ref: AtsRef | null; text: string };

/** Seen before: a posting of the same title or company whose place on the employer's system is known. */
async function inLibrary(posting: FoundPosting, signal?: AbortSignal): Promise<Original | null> {
  const rows = await prisma.posting.findMany({
    where: { atsRef: { not: "" }, OR: [{ title: posting.title }, { matchCompany: companyKey(posting.company) }], NOT: { source: posting.source, externalId: posting.externalId } },
    select: { atsRef: true, title: true, company: true, place: true, description: true },
    orderBy: { lastFoundAt: "desc" },
    take: 20,
  });
  for (const row of rows) {
    const ref = parseAtsRef(row.atsRef);
    const kept = row.description.length >= WHOLE_TEXT;
    if (!ref || !isOriginalOf(posting, kept ? row : { ...row, description: "" })) continue;
    const text = kept ? row.description : (await lookAt(ref, signal)).text;
    if (text && text.length >= WHOLE_TEXT && isOriginalOf(posting, { ...row, description: text })) return { ref, text };
  }
  return null;
}

/** On FreeHire, which reads companies' own boards: those first, then what it found on other sites. */
async function onFreehire(posting: FoundPosting, country: string, signal?: AbortSignal): Promise<Original | null> {
  if (!country || !enabledPortals(await loadJobSearchConfig()).includes("FREEHIRE")) return null;
  const keywords = `${posting.title} ${posting.company}`.replace(/\s+/g, " ").trim().slice(0, 200);
  const found = await askSource({ ...EMPTY_QUERY, keywords, country }, { source: "FREEHIRE" });
  if (!found.ok || signal?.aborted) return null;
  const matches = found.postings
    .filter((other) => !(posting.source === "FREEHIRE" && other.externalId === posting.externalId) && other.description.length >= WHOLE_TEXT && isOriginalOf(posting, other))
    .toSorted((a, b) => Number(isFreehireAts(b.via)) - Number(isFreehireAts(a.via)));
  if (matches.length === 0) return null;
  const ref = isFreehireAts(matches[0].via) ? ((await readFreehire(matches[0].externalId, signal))?.ref ?? null) : null;
  return { ref, text: matches[0].description };
}

/** On a board the user listed in Settings, when it's the company's. */
async function onListedBoard(posting: FoundPosting, signal?: AbortSignal): Promise<Original | null> {
  for (const system of ATS_SYSTEMS) {
    for (const board of await listedBoards(system)) {
      if (!sameCompany(board, posting.company)) continue;
      if (signal?.aborted) return null;
      const jobs = await readBoard(system, board, { keywords: posting.title, signal });
      const job = jobs?.find((other) => other.description.length >= WHOLE_TEXT && isOriginalOf(posting, { ...other, company: posting.company }));
      if (job) return { ref: atsRefFromUrl(job.url) ?? parseAtsRef(`${system}:${board}:${job.externalId}`), text: job.description };
    }
  }
  return null;
}

export async function findOriginal(posting: FoundPosting, country: string, { signal }: { signal?: AbortSignal } = {}): Promise<Original | null> {
  if (!posting.title.trim() || !posting.company.trim()) return null;
  return (await inLibrary(posting, signal)) ?? (await onListedBoard(posting, signal)) ?? (await onFreehire(posting, country, signal));
}

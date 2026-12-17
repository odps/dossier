// (Xperia fork) Which application a career site's form is for, from the
// page's address and title: the posting's own link first (the same page, or
// the same job's id, as Greenhouse's gh_jid on a company site), then the
// company's name in the address or the title. The user can always pick
// another in the /fill window.

export type ApplicationCandidate = {
  id: string;
  company: string;
  role: string;
  postingUrl: string;
  /** The form's own address, when it was found while preparing it. */
  formUrl?: string;
  /** When the user validated it in the queue. */
  approvedAt?: Date | null;
};

/** Score needed to choose one without asking. */
const ENOUGH = 40;

const squash = (text: string) =>
  text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9]+/g, "");

/** Words a company's name often starts with that say nothing about which one it is. */
const GENERIC = new Set(["the", "grupo", "group", "groupe", "gruppe", "la", "el", "los", "las", "les", "die", "der"]);

/** The parts of an address that identify a job: host, path without "/apply", and its ids. */
function urlParts(raw: string): { host: string; path: string; ids: Set<string> } | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  const path = url.pathname
    .toLowerCase()
    .replace(/\/+$/, "")
    .replace(/\/(apply|application|applications|apply-now|applynow|solicitar|aplicar|inscribirse|inscripcion)$/, "");
  const ids = new Set<string>();
  const pieces = [...url.pathname.split(/[/_.]/), ...Array.from(url.searchParams.values())];
  for (const piece of pieces) {
    const value = piece.toLowerCase();
    // Job ids: long numbers, UUIDs, or codes of letters and digits.
    if (/^\d{5,}$/.test(value) || /^[0-9a-f-]{16,}$/.test(value) || (/^[a-z0-9-]{6,}$/.test(value) && /\d/.test(value) && /[a-z]/.test(value))) ids.add(value);
  }
  return { host, path, ids };
}

/** How sure it is that two addresses are the same job's: the same page, the same job's id, or one page under the other. */
function addressScore(here: NonNullable<ReturnType<typeof urlParts>>, address: string | undefined): number {
  const there = address ? urlParts(address) : null;
  if (!there) return 0;
  const sameId = [...here.ids].some((id) => there.ids.has(id));
  if (here.host === there.host && here.path === there.path && here.path !== "") {
    // One page for every job, told apart by an id in its query: another job's.
    return here.ids.size > 0 && there.ids.size > 0 && !sameId ? 50 : 100;
  }
  if (sameId) return 80;
  if (here.host !== there.host) return 0;
  const [shorter, longer] = here.path.length < there.path.length ? [here.path, there.path] : [there.path, here.path];
  return shorter.split("/").filter(Boolean).length >= 2 && longer.startsWith(`${shorter}/`) ? 70 : 0;
}

/** How sure it is that the page is for this application, 0 to 100: by the posting's address or its form's. */
export function applicationScore(page: { url: string; title: string }, candidate: ApplicationCandidate): number {
  const here = urlParts(page.url);
  const score = here ? Math.max(addressScore(here, candidate.postingUrl), addressScore(here, candidate.formUrl)) : 0;
  if (score >= ENOUGH) return score;

  const words = candidate.company.split(/\s+/).map(squash).filter((word) => word.length >= 3 && !GENERIC.has(word));
  const names = [squash(candidate.company), words[0]].filter((name): name is string => Boolean(name) && name.length >= 3);
  if (names.length === 0) return score;
  const where = here ? [...here.host.split("."), ...here.path.split(/[/_-]/)].map(squash) : [];
  const title = squash(page.title);
  const named = names.some((name) => where.includes(name) || where.some((part) => part.startsWith(name) && part.length - name.length <= 4) || title.includes(name));
  if (!named) return score;
  const roleWords = candidate.role.split(/\s+/).map(squash).filter((word) => word.length >= 4);
  const roleInTitle = roleWords.length > 0 && roleWords.filter((word) => title.includes(word)).length >= Math.ceil(roleWords.length / 2);
  return Math.max(score, roleInTitle ? 60 : 40);
}

/** The application the page is most likely for, or null when none is likely enough. At a tie, the one validated last in the queue, then the first (candidates come newest first). */
export function matchApplication(page: { url: string; title: string }, candidates: readonly ApplicationCandidate[]): string | null {
  let best: { id: string; score: number; approved: number } | null = null;
  for (const candidate of candidates) {
    const score = applicationScore(page, candidate);
    const approved = candidate.approvedAt?.getTime() ?? 0;
    if (score >= ENOUGH && (!best || score > best.score || (score === best.score && approved > best.approved))) best = { id: candidate.id, score, approved };
  }
  return best?.id ?? null;
}

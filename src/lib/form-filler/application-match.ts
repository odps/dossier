// (Xperia fork) Which application a career site's form is for, from the
// page's address and title: the posting's own link first (the same page, or
// the same job's id, as Greenhouse's gh_jid on a company site), then the
// company's name in the address or the title. The user can always pick
// another in the /fill window.

export type ApplicationCandidate = { id: string; company: string; role: string; postingUrl: string; /** The form's own address, when it was found while preparing it. */ formUrl?: string; /** When the user validated it in the queue. */ approvedAt?: Date | null };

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

/** How sure it is that the page is for this application, 0 to 100. */
export function applicationScore(page: { url: string; title: string }, candidate: ApplicationCandidate): number {
  const here = urlParts(page.url);
  const posting = candidate.postingUrl ? urlParts(candidate.postingUrl) : null;
  let score = 0;
  if (here && posting) {
    if (here.host === posting.host && here.path === posting.path && here.path !== "") score = 100;
    else if ([...here.ids].some((id) => posting.ids.has(id))) score = 80;
    else if (here.host === posting.host) {
      const [shorter, longer] = here.path.length < posting.path.length ? [here.path, posting.path] : [posting.path, here.path];
      if (shorter.split("/").filter(Boolean).length >= 2 && longer.startsWith(`${shorter}/`)) score = 70;
    }
  }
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

/** The application the page is most likely for, or null when none is likely enough. Candidates newest first win ties. */
export function matchApplication(page: { url: string; title: string }, candidates: readonly ApplicationCandidate[]): string | null {
  let best: { id: string; score: number } | null = null;
  for (const candidate of candidates) {
    const score = applicationScore(page, candidate);
    if (score >= ENOUGH && (!best || score > best.score)) best = { id: candidate.id, score };
  }
  return best?.id ?? null;
}

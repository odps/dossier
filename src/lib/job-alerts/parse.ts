import { createHash } from "node:crypto";

// Job alert emails (Xperia fork): the portals whose terms or robots.txt keep
// programs off their sites (LinkedIn, Indeed, Tecnoempleo, Glassdoor…) send
// the user the jobs that match their searches by email. These parsers turn
// one such email into the jobs it lists: the title, company and place around
// each job's link, and the link itself, cleaned of tracking and of the
// one-time sign-in tokens some carry. Nothing here fetches anything: a
// tracking link is kept as it is (the user opens it), never followed.

/** A portal that sends job alerts, and how its jobs' links look. */
export type AlertPortal = {
  id: string;
  name: string;
  /** Gmail `from:` terms for its alerts: an address, or a domain for every address there. */
  senders: readonly string[];
  /** A job's link; group 1 is its id. Matched against the link with redirect wrappers taken off. */
  job: RegExp;
  /** The job's link to keep, from the link found and its id: the same job, without tracking. */
  canonical: (url: URL, id: string) => string;
  /** Click-tracking links that hide the job's: kept only around a title, with an id made from the job. */
  trackers?: RegExp;
  /** The title from the link's own words when the email has none ("…/desarrollador-java/of-i…"). */
  slug?: (url: URL) => { title: string; place?: string } | null;
  /** Its cards name the company before the title (Glassdoor). */
  companyFirst?: boolean;
};

/** "desarrollador-backend-java" → "Desarrollador backend java". */
function words(slug: string): string {
  const text = decodeURIComponent(slug).replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
  return text ? text[0].toUpperCase() + text.slice(1) : "";
}

const segment = (url: URL, index: number) => url.pathname.split("/").filter(Boolean)[index] ?? "";
const bare = (url: URL) => `${url.origin}${url.pathname}`;

export const ALERT_PORTALS: readonly AlertPortal[] = [
  {
    id: "linkedin",
    name: "LinkedIn",
    senders: ["jobalerts-noreply@linkedin.com", "jobs-noreply@linkedin.com"],
    job: /^https?:\/\/(?:[a-z]{2,3}\.)?(?:www\.)?linkedin\.com\/(?:comm\/)?jobs\/view\/(?:[^/?#]*-)?(\d{6,})/i,
    // Its links carry one-time sign-in tokens (otpToken, midToken): only the job's own address is kept.
    canonical: (_, id) => `https://www.linkedin.com/jobs/view/${id}/`,
  },
  {
    id: "indeed",
    name: "Indeed",
    senders: ["jobalert.indeed.com", "match.indeed.com", "indeed.com"],
    job: /^https?:\/\/(?:[a-z]{2,3}\.)?indeed\.com\/(?:rc\/clk(?:\/dl)?|(?:m\/)?viewjob|pagead\/clk(?:\/dl)?)\?(?:[^#]*&)?jk=([0-9a-f]{16})/i,
    canonical: (url, id) => `https://${url.hostname.toLowerCase()}/viewjob?jk=${id}`,
    // Sponsored jobs link through an ad without the job's id. Its other trackers (cts., engage.) are its menus too: never read.
    trackers: /^https?:\/\/(?:[a-z]{2,3}\.)?indeed\.com\/pagead\/clk/i,
  },
  {
    id: "infojobs",
    name: "InfoJobs",
    senders: ["infojobs.net"],
    job: /^https?:\/\/(?:www\.)?infojobs\.net\/[^/?#]+\/[^/?#]+\/of-i([0-9a-f]{20,40})/i,
    canonical: bare,
    slug: (url) => ({ title: words(segment(url, 1)), place: words(segment(url, 0)) }),
  },
  {
    id: "tecnoempleo",
    name: "Tecnoempleo",
    senders: ["tecnoempleo.com"],
    job: /^https?:\/\/(?:www\.)?tecnoempleo\.com\/[^/?#]+\/[^/?#]*\/rf-([0-9a-f]{12,40})/i,
    canonical: bare,
    slug: (url) => ({ title: words(segment(url, 0)) }),
  },
  {
    id: "infoempleo",
    name: "Infoempleo",
    senders: ["infoempleo.com"],
    job: /^https?:\/\/(?:www\.)?infoempleo\.com\/ofertasdetrabajo\/[^/?#]+\/[^/?#]+\/(\d{4,})/i,
    canonical: bare,
    slug: (url) => ({ title: words(segment(url, 1)), place: words(segment(url, 2)) }),
  },
  {
    id: "glassdoor",
    name: "Glassdoor",
    senders: ["glassdoor.com", "glassdoor.es"],
    job: /^https?:\/\/(?:www\.)?(glassdoor\.[a-z.]+)\/(?:partner\/jobListing\.htm|job-listing\/)[^#]*?[?&](?:jobListingId|jl)=(\d{8,})/i,
    canonical: (url, id) => `https://${url.hostname.toLowerCase()}/job-listing/j?jl=${id}`,
    // Its "matches" emails link only through opaque trackers, menus included: those jobs can't be told apart and aren't read.
    companyFirst: true,
  },
  {
    id: "talent",
    name: "Talent.com",
    senders: ["talent.com"],
    job: /^https?:\/\/(?:[a-z]{2}\.)?talent\.com\/(?:view|redirect)\?(?:[^#]*&)?id=(\d{6,})/i,
    canonical: (url, id) => `https://${url.hostname.toLowerCase()}/view?id=${id}`,
  },
  {
    id: "jooble",
    name: "Jooble",
    senders: ["jooble.org"],
    job: /^https?:\/\/(?:[a-z]{2}\.)?jooble\.org\/(?:desc|away|jdp)\/(-?\d{5,})/i,
    canonical: (url, id) => `https://${url.hostname.toLowerCase()}/desc/${id}`,
  },
  {
    id: "welcometothejungle",
    name: "Welcome to the Jungle",
    senders: ["welcometothejungle.com"],
    // Its alerts link through opaque trackers, menus included: only a job's own link, as in a forwarded or pasted alert, is read.
    job: /^https?:\/\/(?:www\.)?welcometothejungle\.com\/[a-z]{2}\/companies\/([^/?#]+\/jobs\/[^/?#]+)/i,
    canonical: bare,
  },
  {
    id: "trabajos",
    name: "Trabajos.com",
    senders: ["trabajos.com"],
    job: /^https?:\/\/(?:www\.)?trabajos\.com\/ofertas\/(\d{6,})\/([^/?#]*)/i,
    canonical: bare,
    slug: (url) => ({ title: words(segment(url, 2)) }),
  },
  {
    id: "turijobs",
    name: "Turijobs",
    senders: ["turijobs.com"],
    job: /^https?:\/\/(?:www\.)?turijobs\.com\/[a-z-]+\/oferta-trabajo\/[^?#]*?\/(\d{4,})(?:[/?#]|$)/i,
    canonical: bare,
  },
  {
    id: "ticjob",
    name: "Ticjob",
    senders: ["ticjob.es"],
    job: /^https?:\/\/(?:www\.)?ticjob\.es\/esp\/(?:busqueda\/)?trabajo\/[^/?#]+\/(\d{3,})/i,
    canonical: bare,
    slug: (url) => ({ title: words(segment(url, url.pathname.includes("/busqueda/") ? 3 : 2)) }),
  },
  {
    id: "manfred",
    name: "Manfred",
    senders: ["getmanfred.com"],
    job: /^https?:\/\/(?:www\.)?getmanfred\.com\/(?:[a-z]{2}\/)?(?:ofertas-empleo|job-offers)\/(\d{2,})/i,
    canonical: bare,
  },
  {
    id: "domestika",
    name: "Domestika",
    senders: ["domestika.org"],
    job: /^https?:\/\/(?:www\.)?domestika\.org\/[a-z]{2}\/jobs\/(\d{3,})/i,
    canonical: bare,
  },
  {
    id: "wellfound",
    name: "Wellfound",
    senders: ["wellfound.com"],
    job: /^https?:\/\/(?:www\.)?wellfound\.com\/jobs\/(\d{4,})/i,
    canonical: bare,
  },
];

/** A job one alert email lists. */
export type AlertJob = {
  portal: string;
  /** The portal's name, as postings say where they came through ("via"). */
  via: string;
  /** Stable across emails: "linkedin:4012345678". */
  id: string;
  title: string;
  company: string;
  place: string;
  url: string;
  /** What the email says beside the title, company and place (pay, badges, a snippet). */
  details: string;
};

// ─── Links ───────────────────────────────────────────────────────────────────

/** A link without the wrappers mail apps and scanners put around it (Google, Outlook). */
export function unwrap(href: string): string {
  let link = href.trim();
  for (let depth = 0; depth < 3; depth++) {
    if (!URL.canParse(link)) return link;
    const url = new URL(link);
    const inner =
      (/(^|\.)google\.[a-z.]+$/i.test(url.hostname) && url.pathname === "/url" ? (url.searchParams.get("q") ?? url.searchParams.get("url")) : null) ??
      (/safelinks\.protection\.outlook\.com$/i.test(url.hostname) ? url.searchParams.get("url") : null);
    if (!inner) return link;
    link = inner;
  }
  return link;
}

/** Query words that sign someone in or say who they are: a link with one is never kept as it is. */
const SECRET_PARAMS = /[?&](otp|token|auth|login|session|sig|midtoken|midsig|password)[a-z_]*=/i;

type Classified = { portal: AlertPortal; id: string; url: string } | { portal: AlertPortal; tracker: true; url: string } | null;

/** Which portal's job a link is, with its id and clean address; a tracking link that may be one; or null. */
export function classifyLink(href: string, portals: readonly AlertPortal[] = ALERT_PORTALS): Classified {
  const link = unwrap(decodeEntities(href));
  if (!/^https?:\/\//i.test(link) || !URL.canParse(link)) return null;
  const url = new URL(link);
  for (const portal of portals) {
    const match = portal.job.exec(link);
    if (match) {
      // Glassdoor's pattern names its domain first.
      const id = (portal.id === "glassdoor" ? match[2] : match[1]).toLowerCase();
      return { portal, id, url: portal.canonical(url, id) };
    }
  }
  for (const portal of portals) {
    if (portal.trackers?.test(link) && !SECRET_PARAMS.test(url.search)) return { portal, tracker: true, url: link };
  }
  return null;
}

// ─── Text ────────────────────────────────────────────────────────────────────

const ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", middot: "·", bull: "•", hellip: "…", mdash: "—", ndash: "–",
  rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", euro: "€", iexcl: "¡", iquest: "¿", ordf: "ª", ordm: "º", deg: "°", star: "★",
  aacute: "á", eacute: "é", iacute: "í", oacute: "ó", uacute: "ú", ntilde: "ñ", uuml: "ü", ccedil: "ç", agrave: "à", egrave: "è", ograve: "ò",
  Aacute: "Á", Eacute: "É", Iacute: "Í", Oacute: "Ó", Uacute: "Ú", Ntilde: "Ñ", Uuml: "Ü", Ccedil: "Ç", Agrave: "À", Egrave: "È", Ograve: "Ò",
};

/** Text with its HTML entities decoded, named (the common ones), decimal and hex; "&amp;amp;" too, as some alerts double them. */
export function decodeEntities(text: string): string {
  let out = text;
  for (let pass = 0; pass < 2; pass++) {
    out = out.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[A-Za-z]{2,8});/g, (whole, code: string) => {
      if (code[0] === "#") {
        const value = code[1].toLowerCase() === "x" ? Number.parseInt(code.slice(2), 16) : Number(code.slice(1));
        return value > 0 && value <= 0x10ffff ? String.fromCodePoint(value) : whole;
      }
      return ENTITIES[code] ?? ENTITIES[code.toLowerCase()] ?? whole;
    });
  }
  return out;
}

/** HTML as its lines of text: block ends and line breaks start a new one. */
function linesOf(html: string): string[] {
  return decodeEntities(
    html
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/?(p|div|tr|td|th|li|ul|ol|h[1-6]|table|tbody|section|article|center)\b[^>]*>/gi, "\n")
      .replace(/<[^<>]*>/g, " "),
  )
    .split("\n")
    .map((line) => line.replace(/[\s​‌­]+/g, " ").trim())
    .filter(Boolean);
}

/** Words on a link or line that aren't a job's: buttons, badges and the like. */
const GENERIC =
  /^(ver|view|see|show|(apply|aplicar|post[uú]late|postularme|solicitar|inscr[ií]bete|inscribirme|candidat[ae]r?)( now| ahora| ya)?|m[aá]s|more|sign in|iniciar sesi[oó]n|acceder|find jobs|buscar (empleo|ofertas)|details?|detalles|ver (la |m[aá]s )?ofertas?|ver (el )?empleo|ver todo|ver todas?.*|see (all|more).*|view (all|more|job|jobs|details).*|easily apply|easy apply|solicitud sencilla|candidatura (simple|sencilla)|postulaci[oó]n (r[aá]pida|sencilla)|actively hiring|top applicant|new|nuevo|nueva|promoted|promocionad[ao]|unsubscribe|darse de baja|darme de baja|baja|cancelar suscripci[oó]n|gestionar alertas?|manage alerts?|edit(ar)? (alert|alerta).*|help|ayuda|privacy|privacidad|.*\bjobs? (like|similar).*|just posted|reci[eé]n publicad[ao]|hace \d+ .*|\d+ (day|days|hour|hours|d[ií]as?|horas?) ago|publicad[ao] hace .*|[\d.,]+\s*★?)$/i;

/** An alert's own headings, in its plain text: "Your job alert for java in Valencia", "12 nuevas ofertas". */
const HEADING = /(job alert|alerta|preferences|preferencias|saved jobs?|empleos? guardados?|these jobs|estas ofertas|new jobs?|nuev[ao]s (ofertas|empleos)|ofertas nuevas|jobs? (match|for you)|para ti)/i;

/** Whether a line is a job's words rather than a button, a badge or a rating. */
const meaningful = (line: string) => line.length >= 2 && line.length <= 200 && !GENERIC.test(line) && /\p{L}/u.test(line);

/** "Acme · Valencia (Hybrid)" or "Acme - Valencia": a company and a place on one line. */
function companyAndPlace(lines: readonly string[]): { company: string; place: string; rest: string[] } {
  const [first = "", second = "", ...rest] = lines;
  const joined = /^(.+?)\s+[·•|–]\s+(.+)$/.exec(first) ?? /^(.+?)\s+-\s+(.+)$/.exec(first);
  if (joined) return { company: joined[1].trim(), place: joined[2].trim(), rest: [second, ...rest].filter(Boolean) };
  return { company: first, place: second, rest };
}

// ─── Parsing ─────────────────────────────────────────────────────────────────

type Piece = { kind: "text"; lines: string[] } | { kind: "link"; href: string; text: string; lines: string[] };

/** The HTML as text and links in order, without what's never shown. */
function piecesOf(html: string): Piece[] {
  const body = html.replace(/<(script|style|head|title)\b[\s\S]*?<\/\1\s*>/gi, " ").replace(/<!--[\s\S]*?-->/g, " ");
  const pieces: Piece[] = [];
  const ANCHOR = /<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi;
  let last = 0;
  for (const match of body.matchAll(ANCHOR)) {
    const before = linesOf(body.slice(last, match.index));
    if (before.length > 0) pieces.push({ kind: "text", lines: before });
    const href = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(match[1]);
    const lines = linesOf(match[2]);
    pieces.push({ kind: "link", href: href ? (href[1] ?? href[2] ?? href[3] ?? "") : "", text: lines.join(" "), lines });
    last = match.index + match[0].length;
  }
  const after = linesOf(body.slice(last));
  if (after.length > 0) pieces.push({ kind: "text", lines: after });
  return pieces;
}

/** A job's link as found: the lines on each of its links, and the lines before and after them. */
type Found = { portal: AlertPortal; key: string; url: string; anchors: string[][]; before: string[]; after: string[]; tracker: boolean };

const wordsOn = (anchor: readonly string[]) => anchor.join(" ");

const LINES_AFTER = 6;

/** The jobs in an alert's HTML: each job's link, the words on it and the lines around it. */
function fromHtml(html: string, portals: readonly AlertPortal[]): Found[] {
  const pieces = piecesOf(html);
  const found: Found[] = [];
  let current: Found | null = null;
  let pending: string[] = [];
  for (const piece of pieces) {
    if (piece.kind === "text") {
      if (current && current.after.length < LINES_AFTER) current.after.push(...piece.lines.slice(0, LINES_AFTER - current.after.length));
      pending = [...pending, ...piece.lines].slice(-4);
      continue;
    }
    const link = classifyLink(piece.href, portals);
    if (!link) {
      // A button of the same job ("Ver oferta") or a link elsewhere: its words count as a line after the job.
      if (current && piece.text && current.after.length < LINES_AFTER) current.after.push(piece.text);
      continue;
    }
    if ("tracker" in link) {
      // A tracking link stands for a job only around a title: logos and buttons go through them too.
      if (!meaningful(piece.text)) continue;
      current = { portal: link.portal, key: "", url: link.url, anchors: [piece.lines], before: pending, after: [], tracker: true };
      found.push(current);
      pending = [];
      continue;
    }
    const key = `${link.portal.id}:${link.id}`;
    if (current?.key === key) {
      // Another link of the same job (logo, title, button): its words may be the title, and what follows starts again.
      if (piece.text) current.anchors.push(piece.lines);
      if (current.anchors.filter((anchor) => meaningful(wordsOn(anchor))).length <= 1) current.after = [];
      continue;
    }
    const earlier = found.find((job) => job.key === key);
    if (earlier) {
      current = null;
      continue;
    }
    current = { portal: link.portal, key, url: link.url, anchors: piece.text ? [piece.lines] : [], before: pending, after: [], tracker: false };
    found.push(current);
    pending = [];
  }
  return found;
}

const URL_IN_TEXT = /https?:\/\/[^\s<>"')\]]+/g;
const SEPARATOR = /^[-=_*·•]{3,}$/;

/** The jobs in an alert's plain text: each job's link, and the lines of its block above it. */
function fromText(text: string, portals: readonly AlertPortal[]): Found[] {
  const found: Found[] = [];
  let block: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/\s+/g, " ").trim();
    if (!line || SEPARATOR.test(line)) {
      if (SEPARATOR.test(line)) block = [];
      continue;
    }
    const links = line.match(URL_IN_TEXT) ?? [];
    const job = links.map((href) => classifyLink(href, portals)).find((link) => link !== null && !("tracker" in link));
    if (!job || "tracker" in job) {
      if (links.length === 0) block.push(line);
      else block = [];
      continue;
    }
    const key = `${job.portal.id}:${job.id}`;
    if (!found.some((entry) => entry.key === key)) {
      // The alert's own heading may run into the first job's block ("Your job alert for java in Valencia").
      const words = block.filter((entry) => meaningful(entry.replace(/:$/, "")) && !HEADING.test(entry));
      const [title = "", ...after] = words;
      found.push({ portal: job.portal, key, url: job.url, anchors: title ? [[title]] : [], before: [], after, tracker: false });
    }
    block = [];
  }
  return found;
}

const hashOf = (...parts: string[]) => createHash("sha256").update(parts.join("|").toLowerCase()).digest("hex").slice(0, 24);

/** A found job in the shared shape, or null when there's nothing to call it. */
function jobOf(entry: Found): AlertJob | null {
  const url = new URL(entry.url);
  const fromSlug = entry.portal.slug?.(url) ?? null;
  // The shortest of its links' words: a card's whole link holds the title and more.
  const named = entry.anchors.filter((anchor) => meaningful(wordsOn(anchor))).toSorted((a, b) => wordsOn(a).length - wordsOn(b).length);
  const card = named[0]?.filter(meaningful) ?? [];
  let title: string;
  let company: string;
  let place: string;
  let rest: string[];
  if (card.length >= 3) {
    // One link around the whole card: its lines are the job (Glassdoor: company, rating, title, place).
    [title, company] = entry.portal.companyFirst ? [card[1], card[0]] : [card[0], ""];
    ({ company, place, rest } = entry.portal.companyFirst ? { company, place: card[2], rest: card.slice(3) } : companyAndPlace(card.slice(1)));
  } else {
    title = named[0] ? wordsOn(named[0]) : (fromSlug?.title ?? "");
    const after = entry.after.filter((line) => meaningful(line) && line !== title && !entry.anchors.some((anchor) => wordsOn(anchor) === line));
    if (entry.portal.companyFirst) {
      company = entry.before.filter(meaningful).at(-1) ?? "";
      place = after[0] ?? "";
      rest = after.slice(1);
    } else {
      ({ company, place, rest } = companyAndPlace(after));
    }
  }
  title = title.slice(0, 300);
  if (!title) return null;
  if (!place && fromSlug?.place) place = fromSlug.place;
  const id = entry.tracker ? `h${hashOf(title, company, place)}` : entry.key.slice(entry.portal.id.length + 1);
  return {
    portal: entry.portal.id,
    via: entry.portal.name,
    id: `${entry.portal.id}:${id}`.slice(0, 200),
    title,
    company: company.slice(0, 300),
    place: place.slice(0, 300),
    url: entry.url.slice(0, 2000),
    details: rest.join("\n").slice(0, 1000),
  };
}

/**
 * The jobs one alert email lists, each once: from its HTML when it has
 * some, else from its text. Links of any of the portals count, so an alert
 * forwarded or pasted is read too.
 */
export function parseAlert({ html = "", text = "" }: { html?: string; text?: string }, portals: readonly AlertPortal[] = ALERT_PORTALS): AlertJob[] {
  const found = html.trim() ? fromHtml(html, portals) : [];
  const entries = found.length > 0 ? found : fromText(text || (html ? linesOf(html).join("\n") : ""), portals);
  const jobs: AlertJob[] = [];
  for (const entry of entries) {
    const job = jobOf(entry);
    if (job && !jobs.some((other) => other.id === job.id)) jobs.push(job);
  }
  return jobs;
}

function decodeTransfer(body: string, headers: string): string {
  const encoding = /content-transfer-encoding:\s*([\w-]+)/i.exec(headers)?.[1]?.toLowerCase();
  const charset = /charset\s*=\s*"?([\w.:-]+)/i.exec(headers)?.[1] ?? "utf-8";
  let bytes: Buffer;
  if (encoding === "base64") bytes = Buffer.from(body.replace(/\s+/g, ""), "base64");
  else if (encoding === "quoted-printable") {
    const joined = body.replace(/=\r?\n/g, "");
    const out: number[] = [];
    for (let at = 0; at < joined.length; at++) {
      const hex = joined[at] === "=" ? /^[0-9A-Fa-f]{2}$/.exec(joined.slice(at + 1, at + 3)) : null;
      if (hex) {
        out.push(Number.parseInt(hex[0], 16));
        at += 2;
      } else out.push(...Buffer.from(joined[at], "utf8"));
    }
    bytes = Buffer.from(out);
  } else return body;
  try {
    return new TextDecoder(charset).decode(bytes);
  } catch {
    return bytes.toString("utf8");
  }
}

/**
 * What the user pasted (Xperia fork): an alert's source as the mail app
 * shows it ("Show original"), its HTML, or its text. From a source, its HTML
 * part, else its text part, decoded.
 */
export function pastedAlert(pasted: string): { html: string; text: string } {
  const raw = pasted.replace(/\r\n/g, "\n");
  if (/^content-type:\s*multipart\//im.test(raw) || /^content-transfer-encoding:/im.test(raw)) {
    const parts = raw.split(/\n--[^\n]*\n/);
    for (const type of ["text/html", "text/plain"]) {
      for (const part of parts) {
        const split = part.indexOf("\n\n");
        if (split < 0) continue;
        const headers = part.slice(0, split);
        if (!new RegExp(`content-type:\\s*${type}`, "i").test(headers)) continue;
        const body = decodeTransfer(part.slice(split + 2).replace(/\n--[^\n]*--\s*$/, ""), headers);
        return type === "text/html" ? { html: body, text: "" } : { html: "", text: body };
      }
    }
  }
  return /<a\s[^>]*href/i.test(raw) ? { html: raw, text: "" } : { html: "", text: raw };
}

/** Subjects of mail from these portals that isn't an alert: a sent application, a welcome, a check of the address. */
export const NOT_AN_ALERT =
  /(tu candidatura|tu inscripci[oó]n|tu solicitud|te has inscrito|has aplicado|aplicaste|your application|application (was )?sent|you applied|confirm|verifica|bienvenid|welcome|contrase[ñn]a|password)/i;

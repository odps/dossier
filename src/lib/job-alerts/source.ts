import "server-only";

import { googleConnection } from "@/lib/google/account";
import { GoogleError, isGone, isPassing } from "@/lib/google/errors";
import { getMessage, searchMessages, type ReadMail } from "@/lib/google/gmail";
import { JobSearchError } from "@/lib/job-search/errors";
import { POSTED_WITHIN, type FoundPosting, type SearchQuery } from "@/lib/job-search/search";
import { remoteFromText } from "@/lib/job-search/text";
import { fitsLocally, type PortalAdapter } from "@/lib/portals/engine";

import { ALERT_PORTALS, NOT_AN_ALERT, parseAlert, type AlertJob } from "./parse";

// Job alert emails as a portal (Xperia fork): the jobs that LinkedIn,
// Indeed, InfoJobs, Tecnoempleo and the other portals send the user, read
// from their own Gmail with the read access Dossier already has for the
// inbox (gmail.readonly), only from those portals' addresses. Each search
// matches them like a feed: every word in the title or company, the place,
// remote, how recent. Nothing is fetched from the portals themselves, and
// the mail isn't kept: only the jobs, as postings.

/** The portal's id, as its built-in config (built-in/email-alerts.json) and the postings say. */
export const EMAIL_ALERTS = "EMAIL_ALERTS";

/** How far back alerts are read when a search doesn't say: two weeks. */
const DEFAULT_DAYS = 14;
/** At most this many alert emails a search reads. */
const MAX_MAILS = 60;
/** Alerts read before, by message id: an email never changes, so it's fetched and parsed once (only its jobs are kept). */
type Read = { date: Date; jobs: AlertJob[] };
const parsed: Map<string, Read> = ((globalThis as { __dossierAlertMails?: Map<string, Read> }).__dossierAlertMails ??= new Map());
const KEEP_PARSED = 2000;

/** The Gmail search for the portals' alerts in the last `days`. */
export function alertQuery(days: number): string {
  const senders = [...new Set(ALERT_PORTALS.flatMap((portal) => portal.senders))];
  return `from:(${senders.join(" OR ")}) newer_than:${days}d -in:chats`;
}

const NOT_READY =
  "Connect Google in Settings → Google with reading mail switched on, then subscribe to job alerts on LinkedIn, Indeed, InfoJobs, Tecnoempleo or the other portals: Dossier reads them from your inbox.";

/** Throws, in words the user can act on, unless Gmail can be read. */
async function ensureReadable(): Promise<void> {
  const connection = await googleConnection();
  if (connection.status !== "connected" || !connection.canRead) throw new JobSearchError("no-key", NOT_READY);
  if (connection.signInProblem) throw new JobSearchError("key", "Google refused Dossier's access to your mail. Connect again in Settings → Google.");
}

/** A job from an alert as a posting: dated by the email, from the portal it came through. */
export function postingFromAlert(job: AlertJob, date: Date): FoundPosting {
  return {
    source: EMAIL_ALERTS,
    externalId: job.id,
    title: job.title,
    company: job.company,
    place: job.place,
    remote: remoteFromText(job.place, job.title),
    salary: "",
    postedAt: date.toISOString(),
    url: job.url,
    via: job.via,
    description: job.details,
    complete: false,
  };
}

function remember(mail: ReadMail): Read {
  const read = { date: mail.date, jobs: NOT_AN_ALERT.test(mail.subject) ? [] : parseAlert({ html: mail.html, text: mail.text }) };
  if (parsed.size >= KEEP_PARSED) parsed.delete(parsed.keys().next().value!);
  parsed.set(mail.id, read);
  return read;
}

/** The postings in the alerts of the last `days`, newest email first, each job once. */
async function alertPostings(days: number, signal?: AbortSignal): Promise<FoundPosting[]> {
  let ids: string[];
  try {
    ids = await searchMessages(alertQuery(days), { max: MAX_MAILS, signal });
  } catch (error) {
    throw asSearchError(error);
  }
  const postings = new Map<string, FoundPosting>();
  for (const id of ids) {
    signal?.throwIfAborted();
    let read = parsed.get(id);
    if (!read) {
      let mail: ReadMail | null;
      try {
        mail = await getMessage(id, signal);
      } catch (error) {
        // One message Google won't give now doesn't stop the rest.
        if (isPassing(error) || isGone(error)) continue;
        throw asSearchError(error);
      }
      if (!mail) continue;
      read = remember(mail);
    }
    for (const job of read.jobs) if (!postings.has(job.id)) postings.set(job.id, postingFromAlert(job, read.date));
  }
  return [...postings.values()];
}

function asSearchError(error: unknown): unknown {
  if (!(error instanceof GoogleError)) return error;
  if (error.problem === "quota" || error.problem === "unavailable") return new JobSearchError("unavailable", "Gmail isn't answering right now. Try again in a minute.", error.detail);
  return new JobSearchError("key", NOT_READY, error.detail);
}

/** The job alerts portal, in the shape every portal has. */
export const emailAlertsAdapter: PortalAdapter = {
  id: EMAIL_ALERTS,
  async search(query: SearchQuery, _fields, _next, context = {}) {
    await ensureReadable();
    const days = Math.min(30, POSTED_WITHIN.find((option) => option.value === query.postedWithin)?.days ?? DEFAULT_DAYS);
    const now = context.now ?? new Date();
    const postings = (await alertPostings(days, context.signal)).filter((posting) => fitsLocally(posting, query, now));
    return { postings, next: null };
  },
  // The portals' pages aren't read: what the email said is all there is, and the user opens the link.
  async details(posting) {
    return posting.description || null;
  },
  async test() {
    await ensureReadable();
    try {
      await searchMessages(alertQuery(DEFAULT_DAYS), { max: 1 });
    } catch (error) {
      throw asSearchError(error);
    }
  },
};

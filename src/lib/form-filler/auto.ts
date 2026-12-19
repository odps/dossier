import { atsKey, atsRefFromUrl, parseAtsRef } from "@/lib/job-search/ats";

import type { PlannedField } from "./match";
import { forbiddenFillHost } from "./origin";
import type { ScannedField } from "./types";
import { isLeftAlone, rowValue, type RowEdit } from "./window";

// (Xperia fork) Whether a form may be filled without another click: only one
// the user validated in the queue, on the site it was validated for, once.

/** How long after validating it a form may fill by itself. */
export const APPROVAL_MS = 24 * 60 * 60 * 1000;

/** applicationScore() of a page that's the posting's own, or has its job's id. */
const SURE = 80;

/**
 * Hiring systems, form builders and job sites where every company's forms
 * are on one site: there the site alone doesn't say whose form it is.
 */
const SHARED =
  /(^|\.)(greenhouse\.io|lever\.co|ashbyhq\.com|workable\.com|smartrecruiters\.com|gem\.com|careers-page\.com|join\.com|jobvite\.com|icims\.com|google\.com|typeform\.com|airtable\.com|notion\.site|myworkdaysite\.com|successfactors\.(com|eu)|sapsf\.(com|eu)|oraclecloud\.com|rippling\.com|dover\.com|polymer\.co|ycombinator\.com|workatastartup\.com|tally\.so|jotform\.com|zohorecruit\.(com|eu)|office\.com|microsoft\.com|hsforms\.com|hubspot\.com|surveymonkey\.com|wufoo\.com|formstack\.com|cognitoforms\.com|paperform\.co|fillout\.com|forms\.app|zohopublic\.(com|eu)|adp\.com|paylocity\.com|ultipro\.com|dayforcehcm\.com|welcometothejungle\.com|tecnoempleo\.com|infoempleo\.com|talent\.com|wellfound\.com|getmanfred\.com|comeet\.(com|co)|jobylon\.com|jobscore\.com|brassring\.com|infojobs\.net|jobfluent\.com|ticjob\.es|hiringroom\.com|glassdoor\.(com|es))$/i;

const urlOf = (address: string): URL | null => {
  try {
    return new URL(address);
  } catch {
    return null;
  }
};
const withoutWww = (origin: string) => origin.replace(/^https:\/\/www\./, "https://");
/** A page's path as a job's: without a final slash or "/apply". */
const jobPath = (url: URL) =>
  url.pathname
    .toLowerCase()
    .replace(/\/+$/, "")
    .replace(/\/(apply|application)$/, "");

/** The very page of `address`: the same path, and every one of its query's values (a company's, a job's) the same; the page may add its own. */
function samePage(page: URL, address: string): boolean {
  const there = urlOf(address);
  if (!there || withoutWww(there.origin) !== withoutWww(page.origin) || jobPath(there) !== jobPath(page) || jobPath(page) === "") return false;
  return [...there.searchParams.keys()].every((key) => {
    const wanted = there.searchParams.getAll(key);
    const given = page.searchParams.getAll(key);
    return wanted.length === given.length && wanted.every((value, index) => value === given[index]);
  });
}

/** Whether the page is on the site the application's form or posting is on, and is that form. */
function isItsForm(origin: string, pageUrl: string, input: { postingUrl: string; formUrl: string; atsRef: string }): boolean {
  // The same posting in the same hiring system, whichever of its addresses the form opened at.
  const expected = parseAtsRef(input.atsRef) ?? atsRefFromUrl(input.formUrl) ?? atsRefFromUrl(input.postingUrl);
  const here = atsRefFromUrl(pageUrl);
  if (here) return expected !== null && atsKey(here).toLowerCase() === atsKey(expected).toLowerCase();
  const addresses = [input.formUrl, input.postingUrl];
  // On a site every company shares, a job's id in the address isn't enough: another company's may have the same.
  if (SHARED.test(new URL(origin).hostname)) return addresses.some((address) => samePage(new URL(pageUrl), address));
  return addresses.some((address) => {
    const url = urlOf(address);
    return url?.protocol === "https:" && withoutWww(url.origin) === withoutWww(origin);
  });
}

/**
 * Whether the page is the application's form, on its site: what lets the
 * window fill it by itself, and keep its fields with the application.
 * `origin` is the message's own (event.origin), never what the page says.
 */
export function isApplicationsPage(origin: string, pageUrl: string, application: { postingUrl: string; formUrl: string; atsRef: string }): boolean {
  const own = urlOf(origin);
  if (own?.protocol !== "https:" || own.origin !== origin || forbiddenFillHost(own.hostname)) return false;
  // A page that says it's somewhere else isn't to be trusted with anything.
  if (urlOf(pageUrl)?.origin !== origin) return false;
  return isItsForm(origin, pageUrl, application);
}

/** `origin` is the message's own (event.origin, as ?from= was checked), never the address the page says it has. */
export function autoFillDecision(input: {
  enabled: boolean;
  linked: boolean;
  origin: string;
  page: { url: string };
  postingUrl: string;
  formUrl: string;
  atsRef: string;
  score: number;
  approvedAt: Date | null;
  filledAt: Date | null;
  sent: boolean;
  now: Date;
}): "auto" | "ask" {
  const { enabled, linked, approvedAt, filledAt, sent, score, now } = input;
  if (!enabled || !linked || sent || filledAt || !approvedAt || score < SURE) return "ask";
  const age = now.getTime() - approvedAt.getTime();
  if (age < 0 || age > APPROVAL_MS) return "ask";
  return isApplicationsPage(input.origin, input.page.url, input) ? "auto" : "ask";
}

/**
 * Whether the page's form is the one that was validated, for filling it by
 * itself: every required field has its answer, beside the ones that are
 * always the user's. `unmatched` is mergePrepared's.
 */
export function readyToAutoFill(fields: readonly ScannedField[], plan: readonly PlannedField[], edits: Readonly<Record<string, RowEdit>>, unmatched: number): boolean {
  if (unmatched > 0) return false;
  return fields.every((field, index) => {
    const row = plan[index];
    if (!field.required || field.hasValue || isLeftAlone(row) || row.classification.type === "eeo") return true;
    return field.kind === "file" ? row.status === "fill" : rowValue(row, edits[row.id]) !== null;
  });
}

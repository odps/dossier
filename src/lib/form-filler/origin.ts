// (Xperia fork) The site a /fill window may talk to: `?from=`, which the
// bookmarklet sets to its page's origin. The window posts only to this
// exact origin (never "*"), and the browser delivers only if the opener is
// really there; it accepts messages only from it.

const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/;

/** The origin in `from`, or null unless it's exactly an https origin (http for this computer, for tests). */
export function pageOrigin(from: string | null | undefined): string | null {
  if (!from || from.length > 300) return null;
  let url: URL;
  try {
    url = new URL(from);
  } catch {
    return null;
  }
  if (url.origin !== from) return null;
  if (url.protocol === "https:") return url.origin;
  if (url.protocol === "http:" && LOCAL.test(url.hostname)) return url.origin;
  return null;
}

/** Sites with a domain in every country ("es.indeed.com", "glassdoor.co.uk"), and LinkedIn. */
const FORBIDDEN = /(^|\.)((indeed|glassdoor|infojobs)\.[a-z]{2,3}(\.[a-z]{2})?|linkedin\.(com|cn))$/;

/**
 * Sites the bookmarklet never fills, since their terms forbid automation
 * (LinkedIn and the like): there the answers can only be copied. `host` may
 * have a port.
 */
export function forbiddenFillHost(host: string): boolean {
  return FORBIDDEN.test(host.toLowerCase().replace(/:\d+$/, "").replace(/\.$/, ""));
}

/** "https://boards.greenhouse.io" → "boards.greenhouse.io". */
export const originHost = (origin: string) => new URL(origin).host;

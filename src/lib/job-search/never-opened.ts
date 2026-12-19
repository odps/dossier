// (Xperia fork) The sites Dossier never opens on its own, in a module of
// its own so the robots.txt reader can refuse them too without a cycle:
// automatic-access.ts adds robots.txt for everything else.

/** Sites never opened, on any of their domains where they have one for each country. */
const FORBIDDEN = [
  /(^|\.)linkedin(\.[a-z]{2,3}){1,2}$/,
  // LinkedIn's short links.
  /(^|\.)lnkd\.in$/,
  /(^|\.)indeed(\.[a-z]{2,3}){1,2}$/,
  /(^|\.)infojobs(\.[a-z]{2,3}){1,2}$/,
  /(^|\.)glassdoor(\.[a-z]{2,3}){1,2}$/,
  /(^|\.)tecnoempleo\.com$/,
  /(^|\.)infoempleo\.com$/,
  /(^|\.)talent\.com$/,
  /(^|\.)welcometothejungle\.com$/,
  /(^|\.)wellfound\.com$/,
];

/** An address, with https:// when it's written without a scheme; null when it isn't one. */
function addressOf(url: string): URL | null {
  const text = url.trim();
  try {
    return new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
}

const hostOf = (address: URL) => address.hostname.toLowerCase().replace(/\.+$/, "");

/** Whether the address is on a site Dossier never opens. */
export function forbiddenHost(url: string): boolean {
  const address = addressOf(url);
  return address !== null && FORBIDDEN.some((site) => site.test(hostOf(address)));
}

/**
 * Why Dossier never opens an address, not even when the user asks for it
 * with Fetch, or null: a forbidden site, or FreeHire's link to the
 * employer's page, which its robots.txt leaves to people.
 */
export function neverOpened(url: string): string | null {
  if (forbiddenHost(url)) return "That site doesn't let programs read its postings. Open it and paste the posting's text.";
  const address = addressOf(url);
  if (address && /(^|\.)freehire\.me$/.test(hostOf(address)) && /^\/+api\/v1\/go(\/|$)/i.test(address.pathname)) {
    return "That's a FreeHire link only a person may follow. Open it and paste the posting's text.";
  }
  return null;
}

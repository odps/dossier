import { BOOKMARKLET_CODE } from "./bookmarklet-code.generated";

// (Xperia fork) The "Fill with Dossier" link: the bookmarklet's script with
// this Dossier's address and the install's key around it.

/**
 * The javascript: link. The browser percent-decodes it before running it,
 * so "%" (and "#", which would start a fragment, and spaces) are escaped;
 * the script itself is ASCII (bookmarklet/build.ts).
 */
export function bookmarkletHref(origin: string, key: string): string {
  const script = `(()=>{const DOSSIER_FILL=${JSON.stringify({ origin, key })};${BOOKMARKLET_CODE}})()`;
  return `javascript:${script.replace(/[%#\s]/g, (character) => encodeURIComponent(character))}`;
}

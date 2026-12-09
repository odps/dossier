import "server-only";

import { parse } from "node-html-parser";

/** Text from a source's field that may hold HTML ("<strong>Developer</strong> &amp; more"), on one line. */
export function plainText(value: string | null | undefined): string {
  if (!value) return "";
  return parse(value).text.replace(/\s+/g, " ").trim();
}

/** A description in light Markdown ("**Bold**", "- items") as plain text, line breaks kept. */
export function fromMarkdown(value: string | null | undefined): string {
  if (!value) return "";
  return value
    .replace(/\r\n?/g, "\n")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/__(.+?)__/g, "$1")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const fold = (text: string) =>
  text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();

/**
 * Whether a posting's place or title says it's fully remote, in English or
 * Spanish ("Remote - Spain", "100% remoto", "Teletrabajo", "en remoto"):
 * true when it does, null when it doesn't say. Hybrid ("híbrido",
 * "teletrabajo parcial", "teletrabajo posible") isn't remote.
 */
export function remoteFromText(...texts: readonly string[]): true | null {
  const text = fold(texts.join(" "));
  if (/(?<![\p{L}\p{N}])(?:hybrid|hibrido|hibrida|semipresencial|teletrabajo (?:parcial|posible|flexible))(?![\p{L}\p{N}])/u.test(text)) return null;
  return /(?<![\p{L}\p{N}])(?:remote|remoto|remota|teletrabajo|full remote|work from home|wfh)(?![\p{L}\p{N}])/u.test(text) ? true : null;
}

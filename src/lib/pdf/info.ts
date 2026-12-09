import type { DocumentKind } from "@/generated/prisma/enums";
import { DOCUMENT_LABELS } from "@/lib/file-name";

// (Xperia fork) The document information of a printed PDF: who it's by, what
// it's for and its keywords, which job portals and AI screeners read along
// with the text, and nothing about the browser that printed it. Chromium
// only writes a Title, its own user agent as the Creator, and "Skia/PDF" as
// the Producer, and page.pdf() can't change them.
//
// So the PDF gets an incremental update, the way PDF editors save changes: a
// new information dictionary, a cross-reference section for it and a trailer
// pointing at both are appended, and readers take the newest. The bytes
// before stay where they are, except the old Creator, blanked in place so the
// user agent isn't in the file at all. A PDF that isn't laid out as Chromium
// writes them (a cross-reference stream, encryption) is left as it is.

export type PdfInfo = {
  title: string;
  /** The person's name. */
  author?: string;
  /** "Senior Product Designer @ Ledgerly" */
  subject?: string;
  keywords?: string[];
};

/** What the Creator and Producer say instead of the browser. */
const PDF_CREATOR = "Dossier";

/** "Jane Doe – Resume", as the print page's title says it (print-title.ts). */
export const pdfTitle = (name: string, kind: DocumentKind) => (name.trim() ? `${name.trim()} – ${DOCUMENT_LABELS[kind]}` : DOCUMENT_LABELS[kind]);

/** "Senior Product Designer @ Ledgerly", or whichever half there is. */
export const pdfSubject = (role: string, company: string) => [role.trim(), company.trim()].filter(Boolean).join(" @ ");

/** A tailored document's properties without loading it, for PDFs sent or zipped in bulk: the person and the job. */
export const applicationPdfInfo = (name: string, kind: DocumentKind, { role, company }: { role: string; company: string }): PdfInfo => ({
  title: pdfTitle(name, kind),
  author: name.trim(),
  subject: pdfSubject(role, company),
});

const latin1 = (bytes: Uint8Array) => new TextDecoder("latin1").decode(bytes);
const ascii = (text: string) => Uint8Array.from(text, (char) => char.charCodeAt(0));

/** A PDF text string: UTF-16BE with its byte order mark, in hex, so any script fits. */
export function pdfTextString(text: string): string {
  let hex = "FEFF";
  for (let index = 0; index < text.length; index++) hex += text.charCodeAt(index).toString(16).padStart(4, "0").toUpperCase();
  return `<${hex}>`;
}

/** "D:20261209153000Z" */
const pdfDate = (date: Date) => `(D:${date.toISOString().replace(/[-:T]/g, "").slice(0, 14)}Z)`;

/**
 * The end of a literal string that starts at `open` (its "("): strings nest
 * balanced parentheses, and a backslash escapes the next byte.
 */
function literalEnd(text: string, open: number): number {
  let depth = 0;
  for (let index = open; index < text.length; index++) {
    const char = text[index];
    if (char === "\\") index++;
    else if (char === "(") depth++;
    else if (char === ")" && --depth === 0) return index;
  }
  return -1;
}

/** The PDF with `info` as its document information, or unchanged when it isn't laid out as expected. */
export function withPdfInfo(pdf: Uint8Array, info: PdfInfo, now = new Date()): Uint8Array {
  const text = latin1(pdf);
  const trailerAt = text.lastIndexOf("trailer");
  const startxref = /startxref\s+(\d+)\s+%%EOF\s*$/.exec(text);
  if (trailerAt < 0 || !startxref) return pdf;
  const trailer = text.slice(trailerAt, startxref.index);
  const size = /\/Size\s+(\d+)/.exec(trailer);
  const root = /\/Root\s+(\d+\s+\d+\s+R)/.exec(trailer);
  if (!size || !root || /\/Encrypt\b/.test(trailer)) return pdf;
  const id = /\/ID\s*(\[[^\]]*\])/.exec(trailer);

  // Blank the old Creator (the user agent), keeping every byte's place.
  const bytes = pdf.slice();
  const oldInfo = /\/Info\s+(\d+)\s+(\d+)\s+R/.exec(trailer);
  if (oldInfo) {
    const objectAt = text.search(new RegExp(`(^|[^0-9])${oldInfo[1]}\\s+${oldInfo[2]}\\s+obj\\b`));
    const objectEnd = objectAt < 0 ? -1 : text.indexOf("endobj", objectAt);
    const creator = objectAt < 0 ? -1 : text.indexOf("/Creator", objectAt);
    if (creator >= 0 && creator < objectEnd) {
      const open = text.indexOf("(", creator);
      const close = open >= 0 && open < objectEnd ? literalEnd(text, open) : -1;
      if (close > open) bytes.fill(0x20, open + 1, close);
    }
  }

  const number = Number(size[1]);
  const fields = [
    `/Title ${pdfTextString(info.title)}`,
    info.author && `/Author ${pdfTextString(info.author)}`,
    info.subject && `/Subject ${pdfTextString(info.subject)}`,
    info.keywords?.length && `/Keywords ${pdfTextString(info.keywords.join(", "))}`,
    `/Creator (${PDF_CREATOR})`,
    `/Producer (${PDF_CREATOR})`,
    `/CreationDate ${pdfDate(now)}`,
    `/ModDate ${pdfDate(now)}`,
  ].filter(Boolean);
  // The update starts on a line of its own.
  const lead = text.endsWith("\n") ? "" : "\n";
  const objectAt = pdf.length + lead.length;
  const object = `${number} 0 obj\n<<${fields.join("\n")}>>\nendobj\n`;
  const xrefAt = objectAt + object.length;
  const update =
    lead +
    object +
    `xref\n${number} 1\n${String(objectAt).padStart(10, "0")} 00000 n \n` +
    `trailer\n<</Size ${number + 1}\n/Root ${root[1]}\n/Info ${number} 0 R${id ? `\n/ID ${id[1]}` : ""}\n/Prev ${startxref[1]}>>\n` +
    `startxref\n${xrefAt}\n%%EOF\n`;
  const result = new Uint8Array(bytes.length + update.length);
  result.set(bytes);
  result.set(ascii(update), bytes.length);
  return result;
}

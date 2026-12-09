import { strToU8, zipSync } from "fflate";

import { PaperSize } from "@/generated/prisma/enums";
import type { Block, Run } from "@/lib/resume-export";

// (Xperia fork) A Word file (.docx) of a resume or cover letter, for job
// portals that read Word better than PDF (Taleo, some iCIMS). It's the
// smallest package Word, LibreOffice and parsers open: the document, its
// styles, one bulleted list, and the properties, zipped with fflate, so no
// Word library is needed. One column, Calibri, the built-in Title and
// Heading 1 and 2 styles parsers look for, and real list bullets.

export type DocxProperties = {
  title: string;
  /** The person's name. */
  author: string;
  /** "Senior Product Designer @ Ledgerly" */
  subject?: string;
  keywords?: string[];
  /** A language tag, e.g. "en-US". */
  language?: string;
  /** Right to left, e.g. Persian. */
  rtl?: boolean;
  paper: PaperSize;
  /** When it was made; now by default. */
  date?: Date;
};

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

/** Text as XML, without the control characters XML can't hold. */
export const xmlText = (text: string) =>
  text
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

function run({ text, bold, italic }: Run, rtl: boolean): string {
  const props = [bold && "<w:b/><w:bCs/>", italic && "<w:i/><w:iCs/>", rtl && "<w:rtl/>"].filter(Boolean).join("");
  return `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ""}<w:t xml:space="preserve">${xmlText(text)}</w:t></w:r>`;
}

function paragraph(style: string | null, runs: Run[], rtl: boolean, extra = ""): string {
  const props = `${style ? `<w:pStyle w:val="${style}"/>` : ""}${extra}${rtl ? "<w:bidi/>" : ""}`;
  return `<w:p>${props ? `<w:pPr>${props}</w:pPr>` : ""}${runs.filter((part) => part.text).map((part) => run(part, rtl)).join("")}</w:p>`;
}

function blockXml(block: Block, rtl: boolean): string {
  switch (block.kind) {
    case "name":
      return paragraph("Title", [{ text: block.text }], rtl);
    case "headline":
      return paragraph("Subtitle", [{ text: block.text }], rtl);
    case "contact":
      return paragraph("Contact", [{ text: block.items.join(" | ") }], rtl);
    case "heading":
      return paragraph("Heading1", [{ text: block.text }], rtl);
    case "entry":
      return paragraph("Heading2", block.runs, rtl);
    case "text":
      return paragraph(null, block.runs, rtl);
    case "bullet":
      return paragraph("ListBullet", block.runs, rtl, '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>');
    case "gap":
      return paragraph(null, [], rtl);
  }
}

/** Page sizes and margins in twentieths of a point. */
const PAGES: Record<PaperSize, { width: number; height: number; margin: number }> = {
  [PaperSize.A4]: { width: 11906, height: 16838, margin: 1134 },
  [PaperSize.LETTER]: { width: 12240, height: 15840, margin: 1080 },
};

function documentXml(blocks: Block[], { paper, rtl = false }: DocxProperties): string {
  const page = PAGES[paper];
  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:document xmlns:w="${W}"><w:body>` +
    blocks.map((block) => blockXml(block, rtl)).join("") +
    `<w:sectPr><w:pgSz w:w="${page.width}" w:h="${page.height}"/><w:pgMar w:top="${page.margin}" w:right="${page.margin}" w:bottom="${page.margin}" w:left="${page.margin}" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr>` +
    "</w:body></w:document>"
  );
}

/** A paragraph style; sizes in half points, spacing in twentieths of a point. */
function style(id: string, name: string, { size, bold = false, before = 0, after = 80, keepNext = false, outline, border = false, basedOn = "Normal" }: { size?: number; bold?: boolean; before?: number; after?: number; keepNext?: boolean; outline?: number; border?: boolean; basedOn?: string | null }): string {
  return (
    `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/>${basedOn ? `<w:basedOn w:val="${basedOn}"/>` : ""}<w:next w:val="Normal"/><w:qFormat/>` +
    `<w:pPr>${keepNext ? "<w:keepNext/>" : ""}<w:spacing w:before="${before}" w:after="${after}"/>` +
    `${border ? '<w:pBdr><w:bottom w:val="single" w:sz="4" w:space="1" w:color="808080"/></w:pBdr>' : ""}${outline === undefined ? "" : `<w:outlineLvl w:val="${outline}"/>`}</w:pPr>` +
    `<w:rPr>${bold ? "<w:b/><w:bCs/>" : ""}${size ? `<w:sz w:val="${size}"/><w:szCs w:val="${size}"/>` : ""}</w:rPr></w:style>`
  );
}

function stylesXml(language: string): string {
  const lang = xmlText(language);
  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:styles xmlns:w="${W}">` +
    `<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Arial"/><w:color w:val="000000"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="${lang}" w:bidi="${lang}"/></w:rPr></w:rPrDefault>` +
    `<w:pPrDefault><w:pPr><w:spacing w:after="80" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>` +
    style("Normal", "Normal", { basedOn: null }) +
    style("Title", "Title", { size: 40, bold: true, after: 40 }) +
    style("Subtitle", "Subtitle", { size: 26, after: 40 }) +
    style("Contact", "Contact", { after: 160 }) +
    style("Heading1", "heading 1", { size: 26, bold: true, before: 280, after: 100, keepNext: true, outline: 0, border: true }) +
    style("Heading2", "heading 2", { size: 22, before: 160, after: 40, keepNext: true, outline: 1 }) +
    style("ListBullet", "List Bullet", { after: 40 }) +
    "</w:styles>"
  );
}

// One list, its bullet a real "•" character rather than Word's Symbol-font
// glyph, which parsers read as a private-use character.
const NUMBERING =
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:numbering xmlns:w="${W}">` +
  '<w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="singleLevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/>' +
  '<w:pPr><w:ind w:left="360" w:hanging="360"/></w:pPr><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/></w:rPr></w:lvl></w:abstractNum>' +
  '<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>';

const CONTENT_TYPES =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
  '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
  '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
  '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
  '<Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>' +
  '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
  '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>';

const PACKAGE_RELS =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
  '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
  '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>' +
  '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>';

const DOCUMENT_RELS =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
  '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
  '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/></Relationships>';

// No application name and version that say what made it, as with the PDF's Producer.
const APP_PROPERTIES =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Dossier</Application></Properties>';

function coreXml({ title, author, subject, keywords = [], language = "en-US", date = new Date() }: DocxProperties): string {
  const when = `${date.toISOString().slice(0, 19)}Z`;
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
    `<dc:title>${xmlText(title)}</dc:title>${subject ? `<dc:subject>${xmlText(subject)}</dc:subject>` : ""}<dc:creator>${xmlText(author)}</dc:creator>` +
    `${keywords.length > 0 ? `<cp:keywords>${xmlText(keywords.join(", "))}</cp:keywords>` : ""}<dc:language>${xmlText(language)}</dc:language>` +
    `<cp:lastModifiedBy>${xmlText(author)}</cp:lastModifiedBy><dcterms:created xsi:type="dcterms:W3CDTF">${when}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${when}</dcterms:modified>` +
    "</cp:coreProperties>"
  );
}

/** The blocks as a .docx file. */
export function docxFile(blocks: Block[], properties: DocxProperties): Uint8Array {
  // A fixed time in the zip, so the same document gives the same file.
  const mtime = properties.date ?? new Date();
  const part = (xml: string): [Uint8Array, { mtime: Date }] => [strToU8(xml), { mtime }];
  return zipSync(
    {
      // The content types first, as Office writes them.
      "[Content_Types].xml": part(CONTENT_TYPES),
      "_rels/.rels": part(PACKAGE_RELS),
      "word/document.xml": part(documentXml(blocks, properties)),
      "word/_rels/document.xml.rels": part(DOCUMENT_RELS),
      "word/styles.xml": part(stylesXml(properties.language ?? "en-US")),
      "word/numbering.xml": part(NUMBERING),
      "docProps/core.xml": part(coreXml(properties)),
      "docProps/app.xml": part(APP_PROPERTIES),
    },
    { level: 6 },
  );
}

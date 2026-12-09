import { strFromU8, unzipSync } from "fflate";
import mammoth from "mammoth";
import { describe, expect, it } from "vitest";

import { demoProfile } from "@/lib/demo-profile";
import { ENGLISH_LABELS } from "@/lib/document-labels";
import { resumeContent } from "@/lib/resume-content";
import { resumeBlocks } from "@/lib/resume-export";
import { DEFAULT_SECTION_LAYOUT } from "@/lib/resume-sections";

import { docxFile, xmlText } from "./docx";

const blocks = resumeBlocks(resumeContent(demoProfile(), { today: new Date(2026, 8, 28) }), { sections: DEFAULT_SECTION_LAYOUT, labels: ENGLISH_LABELS });
const properties = {
  title: "Jane Doe – Resume",
  author: "Jane Doe",
  subject: "Senior Product Designer @ Ledgerly",
  keywords: ["Figma", "User research"],
  paper: "A4" as const,
  date: new Date(Date.UTC(2026, 8, 28, 12)),
};

describe("docxFile (Xperia fork)", () => {
  it("is a Word package with the parts Word needs, the content types first", () => {
    const parts = unzipSync(docxFile(blocks, properties));
    expect(Object.keys(parts)[0]).toBe("[Content_Types].xml");
    expect(Object.keys(parts).sort()).toEqual(
      ["[Content_Types].xml", "_rels/.rels", "docProps/app.xml", "docProps/core.xml", "word/_rels/document.xml.rels", "word/document.xml", "word/numbering.xml", "word/styles.xml"].sort(),
    );
    const core = strFromU8(parts["docProps/core.xml"]);
    expect(core).toContain("<dc:creator>Jane Doe</dc:creator>");
    expect(core).toContain("<dc:subject>Senior Product Designer @ Ledgerly</dc:subject>");
    expect(core).toContain("<cp:keywords>Figma, User research</cp:keywords>");
    expect(core).toContain("2026-09-28T12:00:00Z");
    expect(strFromU8(parts["word/document.xml"])).toContain('<w:pgSz w:w="11906" w:h="16838"/>');
    expect(strFromU8(parts["word/numbering.xml"])).toContain('<w:lvlText w:val="•"/>');
  });

  it("reads back as headings, list items and text, as parsers of Word files see it", async () => {
    const { value: html } = await mammoth.convertToHtml({ buffer: Buffer.from(docxFile(blocks, properties)) });
    expect(html).toContain("<h1>Experience</h1>");
    expect(html).toContain("<h2><strong>Senior Product Designer</strong>, Northwind Logistics · Mar 2021 – Present</h2>");
    expect(html).toContain("<li>Led the redesign of the carrier portal used daily by 4,000+ dispatchers</li>");
    expect(html).toContain("<p>jane.doe@example.com | +31 6 1234 5678 | Rotterdam, Netherlands | example.com | linkedin.com/in/janedoe-example</p>");
    const { value: text } = await mammoth.extractRawText({ buffer: Buffer.from(docxFile(blocks, properties)) });
    expect(text.startsWith("Jane Doe\n\nSenior Product Designer\n\njane.doe@example.com")).toBe(true);
  });

  it("escapes what XML can't hold as it is", () => {
    expect(xmlText('R&D <team> "A"\u0001')).toBe("R&amp;D &lt;team&gt; &quot;A&quot;");
    const parts = unzipSync(docxFile([{ kind: "text", runs: [{ text: "R&D <b>" }] }], { ...properties, paper: "LETTER", rtl: true }));
    const document = strFromU8(parts["word/document.xml"]);
    expect(document).toContain("R&amp;D &lt;b&gt;");
    expect(document).toContain("<w:bidi/>");
    expect(document).toContain('<w:pgSz w:w="12240" w:h="15840"/>');
  });
});

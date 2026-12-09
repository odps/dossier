import { describe, expect, it } from "vitest";

import { demoLetterUnits, demoProfile, demoResumeUnits } from "@/lib/demo-profile";
import { documentLabels, ENGLISH_LABELS } from "@/lib/document-labels";
import { defaultFrame, withFrame } from "@/lib/letter-frame";
import { resumeContent } from "@/lib/resume-content";
import { DEFAULT_SECTION_LAYOUT } from "@/lib/resume-sections";

import { blocksText, letterBlocks, resumeBlocks, resumeKeywords } from "./resume-export";

const profile = demoProfile();
const today = new Date(2026, 8, 28);
const text = (labels = ENGLISH_LABELS, sections = DEFAULT_SECTION_LAYOUT, options = {}) =>
  blocksText(resumeBlocks(resumeContent(profile, { today, ...options }, labels), { sections, labels }), labels.locale);

describe("resumeBlocks and blocksText (Xperia fork)", () => {
  it("writes the base resume as plain text a portal reads in order", () => {
    const plain = text();
    expect(plain.startsWith("Jane Doe\nSenior Product Designer\njane.doe@example.com | +31 6 1234 5678 | Rotterdam, Netherlands | example.com | linkedin.com/in/janedoe-example\n\nPROFILE\n")).toBe(true);
    expect(plain).toContain(
      [
        "EXPERIENCE",
        "Senior Product Designer, Northwind Logistics · Mar 2021 – Present",
        "Freight platform for European carriers, 300 people",
        "- Led the redesign of the carrier portal used daily by 4,000+ dispatchers",
        "- Built and maintained the design system across six product teams",
        "- Mentored three junior designers through their first year",
        "Skills: Interaction design, Design systems, User research, Workshop facilitation",
        "",
        "Product Designer, Fieldnote · Jun 2018 – Feb 2021",
      ].join("\n"),
    );
    expect(plain).toContain("\nEDUCATION\nMSc Design for Interaction, TU Delft · 2013 – 2015\nThesis on trust in automated scheduling tools\n");
    expect(plain).toContain("\nCERTIFICATIONS\nCertified Accessibility Specialist, Inclusive Design Institute · Jun 2022\nValid until Jun 2028 · Credential ID IDI-20481 · verify.example.org/IDI-20481\n");
    // No marks, no tabs, and every line from the left.
    expect(plain).not.toMatch(/\*\*|\t|^ /m);
    expect(plain.endsWith("\n")).toBe(true);
  });

  it("follows the resume's order, headings and sections left out (#297, #339)", () => {
    const sections = { order: ["skills", "experience"], off: ["projects", "publications", "certifications"], titles: { experience: "Work history" } };
    const plain = text(ENGLISH_LABELS, sections);
    expect(plain.indexOf("SKILLS")).toBeLessThan(plain.indexOf("WORK HISTORY"));
    expect(plain).not.toContain("PROJECTS");
    expect(plain).not.toContain("Tidewater");
  });

  it("writes headings and dates in the document's language", () => {
    const plain = text(documentLabels("German"));
    expect(plain).toContain("\nBERUFSERFAHRUNG\n");
    expect(plain).toContain("· März 2021 – Heute");
  });

  it("writes a tailored resume from its units, and gives its top skills as keywords", () => {
    const content = resumeContent(profile, { units: demoResumeUnits(), today }, ENGLISH_LABELS);
    const blocks = resumeBlocks(content, { sections: DEFAULT_SECTION_LAYOUT, labels: ENGLISH_LABELS });
    expect(blocks[0]).toEqual({ kind: "name", text: "Jane Doe" });
    expect(blocks.filter((block) => block.kind === "heading").map((block) => block.kind === "heading" && block.text)).toContain("Experience");
    expect(blocks.find((block) => block.kind === "entry")).toEqual({
      kind: "entry",
      runs: [{ text: "Senior Product Designer", bold: true }, { text: ", Northwind Logistics" }, { text: " · Mar 2021 – Present" }],
    });
    expect(resumeKeywords(content).length).toBeGreaterThan(0);
    expect(resumeKeywords(content).length).toBeLessThanOrEqual(10);
  });

  it("keeps bold in the blocks and leaves it out of the text (#368)", () => {
    const bold = { ...profile, experience: [{ ...profile.experience[0], bullets: "Cut onboarding time by **40%**" }] };
    const blocks = resumeBlocks(resumeContent(bold, { today }), { sections: DEFAULT_SECTION_LAYOUT, labels: ENGLISH_LABELS });
    expect(blocks.find((block) => block.kind === "bullet")).toEqual({ kind: "bullet", runs: [{ text: "Cut onboarding time by " }, { text: "40%", bold: true }] });
    expect(blocksText(blocks)).toContain("- Cut onboarding time by 40%\n");
  });

  it("writes a cover letter from its sender to the name under it", () => {
    const frame = defaultFrame({ basics: profile.basics, company: "Ledgerly", location: "Amsterdam", date: new Date(Date.UTC(2026, 8, 28)), dateFormat: "DAY_MONTH_YEAR" });
    const plain = blocksText(letterBlocks(withFrame(demoLetterUnits(), frame), "Warm regards,"));
    expect(plain.startsWith("Jane Doe\njane.doe@example.com | +31 6 1234 5678 | Rotterdam, Netherlands | example.com | linkedin.com/in/janedoe-example\n\n28 September 2026\n\nLedgerly · Hiring team\nAmsterdam\n\n")).toBe(true);
    expect(plain.endsWith("\n\nWarm regards,\nJane Doe\n")).toBe(true);
  });
});

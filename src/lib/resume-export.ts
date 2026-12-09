import { SIGN_OFF_UNIT, type Unit } from "@/lib/application-data";
import { citationSpans, citationText } from "@/lib/citation";
import type { DocumentLabels } from "@/lib/document-labels";
import { isFrameUnit } from "@/lib/letter-frame";
import { sectionsWithContent, type ResumeContent } from "@/lib/resume-content";
import { customKey, sectionHeading, shownSections, type SectionLayout } from "@/lib/resume-sections";
import { skillLine, skillNamesIn } from "@/lib/skill-groups";

// (Xperia fork) A resume or cover letter as plain blocks of text, for the
// copies job portals read best (audit of 9 December 2026, §1): the plain text
// for "paste your resume" boxes and the single-column Word file (docx.ts).
// Always one column, the contact details first, every role's dates in its
// title line, and bullets as list items, whatever the theme.

/** A run of text, bold or italic as the resume shows it. */
export type Run = { text: string; bold?: boolean; italic?: boolean };

export type Block =
  | { kind: "name"; text: string }
  | { kind: "headline"; text: string }
  /** Email, phone, place and links, as text. */
  | { kind: "contact"; items: string[] }
  /** A section's title. */
  | { kind: "heading"; text: string }
  /** A role's, project's or degree's title line: "Title, Company · Sep 2015 – May 2018". */
  | { kind: "entry"; runs: Run[] }
  | { kind: "text"; runs: Run[] }
  | { kind: "bullet"; runs: Run[] }
  /** An empty line, between a letter's parts. */
  | { kind: "gap" };

const plain = (text: string): Run[] => (text ? [{ text }] : []);

/** **bold** and *italic* as runs (#218, #368). */
const marked = (text: string): Run[] =>
  citationSpans(text).map((span) => ({ text: span.text, ...(span.bold && { bold: true }), ...(span.italic && { italic: true }) }));

/** "Title, Company · dates", the title in bold. */
function entry(title: string, at: string, dates: string): Block {
  const runs: Run[] = [...(title ? [{ text: title, bold: true }] : []), ...plain(title && at ? `, ${at}` : at)];
  if (dates) runs.push({ text: runs.length > 0 ? ` · ${dates}` : dates });
  return { kind: "entry", runs };
}

const bullets = (lines: string[]): Block[] => lines.map((line) => ({ kind: "bullet", runs: marked(line) }));
const skillsUsed = (skills: string[], labels: DocumentLabels): Block[] =>
  skills.length > 0 ? [{ kind: "text", runs: [{ text: `${labels.skills}: `, bold: true }, { text: skills.join(", ") }] }] : [];
const lines = (text: string) =>
  text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

/**
 * The resume as blocks: name, headline and contact details, then each
 * section that has something to show, in the resume's order and with its
 * headings (#297, #339). The photo is left out.
 */
export function resumeBlocks(content: ResumeContent, { sections, labels }: { sections: SectionLayout; labels: DocumentLabels }): Block[] {
  const blocks: Block[] = [{ kind: "name", text: content.name }];
  if (content.headline) blocks.push({ kind: "headline", text: content.headline });
  if (content.contacts.length > 0) blocks.push({ kind: "contact", items: content.contacts });

  const role = (entryOf: ResumeContent["experience"][number]): Block[] => [
    entry(entryOf.role, entryOf.company, entryOf.dates),
    ...(entryOf.descriptor ? [{ kind: "text", runs: plain(entryOf.descriptor) } as Block] : []),
    ...bullets(entryOf.bullets),
    ...skillsUsed(entryOf.skills, labels),
  ];
  const drawn: Record<string, () => Block[]> = {
    summary: () => lines(content.summary).map((line) => ({ kind: "text", runs: plain(line) })),
    experience: () => content.experience.flatMap(role),
    volunteering: () => content.volunteering.flatMap(role),
    projects: () =>
      content.projects.flatMap((project) => [entry(project.name, project.link, project.dates), ...bullets(project.bullets), ...skillsUsed(project.skills, labels)]),
    education: () => content.education.flatMap((degree) => [entry(degree.degree, degree.school, degree.dates), ...lines(degree.notes).map((line): Block => ({ kind: "text", runs: plain(line) }))]),
    certifications: () =>
      content.certifications.flatMap((certification) => {
        const details = [...certification.details, ...(certification.link ? [certification.link] : [])].join(" · ");
        return [entry(certification.name, certification.issuer, certification.date), ...(details ? [{ kind: "text", runs: plain(details) } as Block] : [])];
      }),
    publications: () =>
      content.publications.map((publication) => ({ kind: "text", runs: [...marked(publication.citation), ...plain(publication.link && ` ${publication.link}`)] })),
    references: () =>
      content.references.flatMap((reference) => [
        entry(reference.name, "", ""),
        ...[reference.role, reference.contact].filter(Boolean).map((line): Block => ({ kind: "text", runs: plain(line) })),
      ]),
    skills: () =>
      lines(content.skills).map((line) => {
        const { label, text } = skillLine(line);
        return { kind: "text", runs: label ? [{ text: `${label}: `, bold: true }, { text }] : plain(text) };
      }),
    languages: () => lines(content.languages).map((line) => ({ kind: "text", runs: plain(line) })),
  };
  for (const section of content.customSections) {
    drawn[customKey(section.id)] = () =>
      section.format === "INLINE"
        ? [{ kind: "text", runs: plain(section.items.map((item) => item.title).join(" · ")) }]
        : section.format === "LINES"
          ? section.items.map((item) => ({ kind: "text", runs: [...marked(item.title), ...plain(item.link && ` ${item.link}`)] }))
          : section.items.flatMap((item) => [entry(item.title, item.subtitle, item.dates), ...bullets(item.bullets), ...(item.link ? [{ kind: "text", runs: plain(item.link) } as Block] : [])]);
  }

  const usual: Record<string, string> = {
    summary: labels.profile,
    experience: labels.experience,
    volunteering: labels.volunteering,
    projects: labels.projects,
    education: labels.education,
    certifications: labels.certifications,
    publications: labels.publications,
    references: labels.references,
    skills: labels.skills,
    languages: labels.languages,
    ...Object.fromEntries(content.customSections.map((section) => [customKey(section.id), section.title])),
  };
  for (const key of shownSections(sections, sectionsWithContent(content))) {
    const drawnBlocks = drawn[key]?.() ?? [];
    if (drawnBlocks.length === 0) continue;
    blocks.push({ kind: "heading", text: sectionHeading(sections, key, usual[key] ?? key) }, ...drawnBlocks);
  }
  return blocks;
}

/**
 * A cover letter's parts (withFrame's, in reading order) as blocks: the
 * sender's name and contact line, the date, the recipient, the greeting, the
 * paragraphs, the sign-off and the name under it, with a gap between them.
 */
export function letterBlocks(parts: Unit[], signOff: string): Block[] {
  const text = (id: string) => parts.find((unit) => unit.id === id)?.text.trim() ?? "";
  const [name = "", ...contactLines] = text("sender").split("\n");
  const groups: Block[][] = [
    [
      ...(name.trim() ? [{ kind: "name", text: name.trim() } as Block] : []),
      ...contactLines.flatMap((line): Block[] => {
        const items = line
          .split(/\s+·\s+/)
          .map((item) => item.trim())
          .filter(Boolean);
        return items.length > 0 ? [{ kind: "contact", items }] : [];
      }),
    ],
    plainLines(text("date")),
    plainLines(text("recipient")),
    plainLines(text("greeting")),
    ...parts.filter((unit) => !isFrameUnit(unit.id) && unit.id !== SIGN_OFF_UNIT).map((unit) => plainLines(unit.text)),
    [...plainLines(parts.find((unit) => unit.id === SIGN_OFF_UNIT)?.text.trim() || signOff), ...plainLines(text("signature"))],
  ].filter((group) => group.length > 0);
  return groups.flatMap((group, index) => (index === 0 ? group : [{ kind: "gap" } as Block, ...group]));
}

const plainLines = (text: string): Block[] => lines(text).map((line) => ({ kind: "text", runs: plain(line) }));

const runsText = (runs: Run[]) => runs.map((run) => run.text).join("");

/**
 * The blocks as plain text, as a "paste your resume" box takes it: section
 * titles in capitals on a line of their own after an empty line, an empty
 * line between entries, and "- " before each bullet. No marks, no tabs.
 */
export function blocksText(blocks: Block[], locale = "en-US"): string {
  const out: string[] = [];
  blocks.forEach((block, index) => {
    const previous = blocks[index - 1];
    switch (block.kind) {
      case "name":
      case "headline":
        out.push(block.text);
        break;
      case "contact":
        out.push(block.items.join(" | "));
        break;
      case "heading":
        out.push("", block.text.toLocaleUpperCase(locale));
        break;
      case "entry":
        if (previous && previous.kind !== "heading") out.push("");
        out.push(runsText(block.runs));
        break;
      case "text":
        out.push(runsText(block.runs));
        break;
      case "bullet":
        out.push(`- ${runsText(block.runs)}`);
        break;
      case "gap":
        out.push("");
        break;
    }
  });
  return `${out.join("\n").trim()}\n`;
}

/** The resume's skills for its PDF's and Word file's keywords: the first ten. */
export function resumeKeywords(content: ResumeContent): string[] {
  return skillNamesIn(content.skills).map(citationText).filter(Boolean).slice(0, 10);
}

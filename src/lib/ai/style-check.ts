import { CLICHES } from "@/lib/ai/tasks/prompt-parts";
import type { Unit } from "@/lib/application-data";
import { lineText } from "@/lib/changed-lines";
import { isParagraph } from "@/lib/letter-frame";
import { isBulletUnit, isVerbatimUnit } from "@/lib/unit-text";

// (Xperia fork) What a recruiter would mind in a resume and letter that code
// can find: a letter too long, clichés, the letter repeating the resume. It
// only points: the review (tasks/review-application.ts) decides what to do.

export type StyleFinding = {
  document: "RESUME" | "COVER_LETTER";
  unitId: string;
  rule: "length" | "cliche" | "em-dash" | "repeats-resume" | "address" | "empty";
  detail: string;
};

/** The letter is asked for at 200 to 300 words; a little over or under is nobody's problem. */
const LETTER_WORDS = { from: 150, to: 330 };
/** About two lines on the page. */
const MAX_BULLET = 220;
/** This many words in a row in both documents is a sentence copied, not a term shared. */
const REPEATED_WORDS = 6;

/** Lowercase, without accents: "Gestión" and "gestion" are one word. */
const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const wordsOf = (text: string) => fold(text).match(/[\p{L}\p{N}][\p{L}\p{N}'’+#.-]*/gu)?.map((word) => word.replace(/[.'’-]+$/, "")) ?? [];

/** Each cliché with its gender and number: "apasionado" is "apasionada" and "proactivos" too. */
const CLICHE_PATTERNS = CLICHES.map((cliche) => {
  const words = fold(cliche).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const ending = /o$/.test(words) && !words.includes(" ") ? `${words.slice(0, -1)}[oa]s?` : words;
  return { cliche, pattern: new RegExp(`(?<![\\p{L}\\p{N}])${ending}(?![\\p{L}\\p{N}])`, "u") };
});

// How a Spanish letter talks to its reader: as tú or vosotros, or as usted. As written, so "OS" isn't "os".
const INFORMAL = /(?<![\p{L}])(?:[Tt]ú|[Tt]e|[Tt]us?|[Cc]ontigo|[Vv]osotr[oa]s|[Vv]uestr[oa]s?|os)(?![\p{L}])/gu;
const FORMAL = /(?<![\p{L}])(?:[Uu]stedes|[Uu]sted|[Ll]es? (?:escribo|agradezco|agradecería|saludo|saluda|envío|adjunto|invito|propongo|comento|gustaría|interesa|parece)|[Aa] su disposición|[Ss]u (?:equipo|empresa|oferta|anuncio|compañía|atención|tiempo))(?![\p{L}])/gu;

export function checkStyle(resume: readonly Unit[], letter: readonly Unit[]): StyleFinding[] {
  const findings: StyleFinding[] = [];
  const paragraphs = letter.filter(isParagraph);
  // What's copied from the profile word for word isn't the AI's to change.
  const written = resume.filter((unit) => !isVerbatimUnit(unit.id) && !["skills", "languages"].includes(unit.id));
  const both = [...written.map((unit) => ({ document: "RESUME" as const, unit })), ...paragraphs.map((unit) => ({ document: "COVER_LETTER" as const, unit }))];

  const count = paragraphs.reduce((sum, unit) => sum + wordsOf(unit.text).length, 0);
  if (count > LETTER_WORDS.to || (count > 0 && count < LETTER_WORDS.from)) {
    const longest = paragraphs.reduce((most, unit) => (wordsOf(unit.text).length > wordsOf(most.text).length ? unit : most));
    findings.push({ document: "COVER_LETTER", unitId: longest.id, rule: "length", detail: `The letter has ${count} words; 200 to 300 is usual.` });
  }

  for (const { document, unit } of both) {
    const add = (rule: StyleFinding["rule"], detail: string) => findings.push({ document, unitId: unit.id, rule, detail });
    // A degree's notes may well be empty.
    if (!unit.text.trim() && !unit.id.startsWith("education:")) {
      add("empty", "It has no text.");
      continue;
    }
    if (isBulletUnit(unit.id)) {
      for (const line of unit.text.split("\n").map(lineText)) if (line.length > MAX_BULLET) add("length", `A bullet of ${line.length} characters: “${line.slice(0, 60).trimEnd()}…”`);
    }
    const folded = fold(unit.text);
    for (const { cliche, pattern } of CLICHE_PATTERNS) if (pattern.test(folded)) add("cliche", `“${cliche}”`);
    if (/\u2014/.test(unit.text)) add("em-dash", "It has an em-dash.");
  }

  const said = new Set<string>();
  for (const unit of written) for (const line of unit.text.split("\n")) for (const run of runsOf(line)) said.add(run);
  for (const unit of paragraphs) {
    const repeated = runsOf(unit.text).find((run) => said.has(run));
    if (repeated) findings.push({ document: "COVER_LETTER", unitId: unit.id, rule: "repeats-resume", detail: `“${repeated}…” is in the resume too.` });
  }

  const informal = paragraphs.filter((unit) => unit.text.match(INFORMAL));
  const formal = paragraphs.filter((unit) => unit.text.match(FORMAL));
  if (informal.length > 0 && formal.length > 0) {
    // The odd one out: the form fewer paragraphs use.
    const [fewer, form] = informal.length <= formal.length ? [informal, "tú"] : [formal, "usted"];
    findings.push({ document: "COVER_LETTER", unitId: fewer[0].id, rule: "address", detail: `It uses ${form}, and the rest of the letter doesn't.` });
  }
  return findings;
}

/** Every run of REPEATED_WORDS words in a text. */
function runsOf(text: string): string[] {
  const words = wordsOf(text);
  return words.slice(0, Math.max(0, words.length - REPEATED_WORDS + 1)).map((_, index) => words.slice(index, index + REPEATED_WORDS).join(" "));
}

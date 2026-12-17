import { skillKey } from "@/lib/demand-count";

import type { FactorAnswers, RequirementAnswer } from "./factors";

// (Xperia fork) The years of experience a posting asks for, read in code
// from English and Spanish (and the other languages search filters read),
// and held against the years the profile has: models add up dates badly
// (#279). Anything unclear reads as no years asked for.

/** Higher figures are a company's age or a person's, never what a posting asks for. */
const MOST_YEARS = 12;
/** From this share of the years asked for, a requirement counts as partly shown; under it, as not shown. */
const PARTLY_FROM = 0.6;

const NUMBER_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12,
};

const NUMBER = String.raw`\d{1,2}(?:[.,]\d)?|${Object.keys(NUMBER_WORDS).join("|")}`;
const MORE = String.raw`(?:\s*\+|\s*(?:o|ó|or)\s+(?:más|mas|more)|\s*plus)?`;
const YEAR_WORD = String.raw`(?:years?|yrs?|a[nñ]os?|jahren?|jaar|ans|années)`;

/**
 * "5+ years", "3-5 years", "3 a 6 años", "entre 3 y 6 años", "between three
 * and five years", "5 o más años", "cinco (5) años". "and" and "y" only join
 * a range after "between": "Python 3 y 5 años" isn't one.
 */
const YEARS = new RegExp(
  String.raw`(?<![\p{L}\p{N}.,])(?:(?:between|entre)\s+(${NUMBER})\s+(?:and|y|e)\s+(?:${NUMBER})|(${NUMBER})${MORE}\s*(?:-|–|—|to|a|o|or|bis|à)\s*(?:${NUMBER})|(${NUMBER}))${MORE}(?:\s*\(\s*\d{1,2}\s*\+?\s*\))?[\s-]*(?:full\s+|completos\s+)?${YEAR_WORD}(?![\p{L}\p{N}])`,
  "giu",
);

/** What follows or goes before the years of something else: a degree's length, an age, a warranty, when something happened. */
const AFTER_OTHER = /^['’]?\s*(?:ago|old|de\s+(?:edad|antig[uü]edad|garant[ií]a|contrato|duraci[oó]n)|(?:of\s+)?(?:warranty|guarantee)|(?:contract|degree|university|college|bachelor|programme|program|plan)\b|running\b|seguidos\b)/iu;
const BEFORE_OTHER = /(?:\b(?:hace|since|desde\s+hace|(?:in|over|during|for|within)\s+the\s+(?:last|past|next|coming)|(?:en|durante)\s+los\s+(?:[uú]ltimos|pr[oó]ximos)|in\s+(?:just|only|under|less\s+than)|(?:grado|carrera|contrato|garant[ií]a|licenciatura|diplomatura|titulaci[oó]n|estudios|ciclo|m[aá]ster|curso)\s+(?:universitari[oa]s?\s+)?de|(?:degree|programme|program|course|contract)\s+of))\s*$/iu;

type Mention = { years: number; start: number; end: number };

const figure = (text: string) => NUMBER_WORDS[text.toLowerCase()] ?? Number(text.replace(",", "."));

function mentions(text: string): Mention[] {
  return [...text.matchAll(YEARS)].flatMap((match) => {
    const years = figure(match[1] ?? match[2] ?? match[3]);
    const end = match.index + match[0].length;
    if (years > MOST_YEARS || AFTER_OTHER.test(text.slice(end)) || BEFORE_OTHER.test(text.slice(0, match.index))) return [];
    return [{ years, start: match.index, end }];
  });
}

/** Two ways to meet it ("3 years, or 1 year with a master's"), rather than two things asked for. */
const ALTERNATIVE = /(?<![\p{L}])(?:or|o|bien)(?![\p{L}])(?!.*(?:[,.;]|(?<![\p{L}])(?:and|y|e)(?![\p{L}])))/iu;

/** What a line's mentions come to: the most of them, or the least where they are ways to meet the same thing. */
function combined(text: string, found: readonly Mention[]): number | null {
  if (found.length === 0) return null;
  let asked = found[0].years;
  found.slice(1).forEach(({ years, start }, index) => {
    asked = ALTERNATIVE.test(text.slice(found[index].end, start)) ? Math.min(asked, years) : Math.max(asked, years);
  });
  return asked;
}

/**
 * The years one line asks for: the lowest of a range, the most when it asks
 * for several ("5 years in software, 2 with Python"), the least of two ways
 * to meet it, without what would only be nice; null when it asks for none.
 */
export function yearsInLine(line: string): number | null {
  const text = line.normalize("NFC");
  // A line can be a must-have and still say "5+ is a plus" of more years.
  return combined(
    text,
    mentions(text).filter((mention) => {
      const from = sentenceStart(text, mention.start);
      return !isOptional(text.slice(from), { ...mention, start: mention.start - from, end: mention.end - from });
    }),
  );
}

/** Where the sentence `at` is in starts, so what makes years optional in one doesn't reach the next. */
const sentenceStart = (text: string, at: number) => /^[\s\S]*[.!?;]\s+/u.exec(text.slice(0, at))?.[0].length ?? 0;

const most = (years: readonly (number | null)[]) => years.reduce<number | null>((top, value) => (value !== null && (top === null || value > top) ? value : top), null);

/** The most years any of these requirements asks for. */
export function requiredYears(lines: readonly string[]): number | null {
  return most(lines.map(yearsInLine));
}

const words = (pattern: string) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${pattern})(?![\\p{L}\\p{N}])`, "iu");

// Words that make something optional, said before the years ("ideally 3
// years") or after them in the same clause ("3 years with Kafka is a plus").
// "5+ years, ideally in a bank" still asks for 5.
const A_PLUS = "an? (?:big |huge |strong )?plus|plus points?|(?:un|como|es) plus|bonus(?: points)?|nice[- ]to[- ]haves?|good to have|desirable|desired|optional|advantage|not required|valorables?|deseables?|opcional(?:es)?|no imprescindibles?|von vorteil|w[üu]nschenswert|preferred";
const OPTIONAL = words(`${A_PLUS}|preferabl[ey]|ideally|se valorar[áa]n?|valoramos|valoraremos|preferible(?:mente)?|idealmente`);
const A_PLUS_AFTER = words(A_PLUS);
const ONLY_A_PLUS = new RegExp(`[,;(]\\s*(?:es |is |it's )?(?:${A_PLUS})\\W*$`, "iu");
const isOptional = (text: string, { start, end }: Mention) => {
  const after = text.slice(end);
  return OPTIONAL.test(text.slice(0, start)) || A_PLUS_AFTER.test(/^[^,;(]*/.exec(after)![0]) || ONLY_A_PLUS.test(after);
};

/** A sentence that asks, whoever else it talks about. */
const ASKS = words(
  "you(?:'ve|’ve|'ll|’ll)?|must|at least|minimum|min\\.?|required?|requires?|requirements?|we need|looking for|seek(?:ing)?|al menos|m[ií]nim[oa]s?|imprescindibles?|necesari[oa]|requerid[oa]s?|requisitos?|requerimos|se requieren?|buscamos|necesitamos|se necesita|debes|tienes|aport(?:as|es)|mindestens",
);
/** A sentence about the company: how long it has been going, or its team's own experience. */
const COMPANY = words(
  "contamos con|llevamos|llevan|somos|avalan?|nuestra (?:trayectoria|experiencia|empresa|compa[ñn][ií]a)|fundad[oa]s?|(?:la|una) (?:empresa|compa[ñn][ií]a|consultora)|en el mercado|we have|we are|we bring|we(?:'ve|’ve|'re|’re)|our (?:company|team|experience|history|clients?|track record)|founded|years in business|(?:in|on) the market|(?:a|the) company|wir sind|wir haben",
);
/** What makes years in free text years of experience: said so, asked for, or listed as one ("5+ years in data engineering"). */
const EXPERIENCE = /experience|erfahrung|ervaring|expérience|experiencia|track record|background|trayectoria|recorrido/iu;
const LISTED = /^\W*(?:(?:with|con|have|tener|m[áa]s\s+de|more\s+than|over|\+)\s*)*$/iu;
const CONTINUES = /^\W{0,3}\s*(?:in|as|with|of|at|en|como|con|de|\p{L}+(?:ing|ando|iendo))(?![\p{L}])/iu;

/** Headings, with a colon or by their usual words: a short line of its own without years. */
const HEADING = words(
  "requirements?|requisitos?|qualifications?|responsibilities|responsabilidades|funciones|about|sobre|benefits|beneficios|we offer|ofrecemos|you(?:'ll|’ll)? bring|your profile|tu perfil|skills|experience|experiencia|what|qué|who|qui[ée]n",
);
const isHeading = (line: string) =>
  !/^\s*(?:[-*•·▪◦–]|\d+[.)])\s/.test(line) && line.trim().split(/\s+/).length <= 6 && mentions(line).length === 0 && (/:\W*$/.test(line) || (!/[.,;]\s*$/.test(line) && (OPTIONAL.test(line) || HEADING.test(line))));

/**
 * The same from a posting's free text: the most years it asks for, without
 * its optional lines (or the ones under an optional heading) and without
 * what it says of the company ("con más de 10 años en el sector, somos…").
 */
export function yearsAskedInText(description: string): number | null {
  let optional = false;
  const asked: (number | null)[] = [];
  for (const line of description.normalize("NFC").replace(/[*_]{2}/g, "").split(/\r?\n/)) {
    if (!line.trim()) continue;
    if (isHeading(line)) optional = OPTIONAL.test(line);
    else if (!optional) asked.push(...line.split(/(?<=[.!?;])\s+/).map(askedInSentence));
  }
  return most(asked);
}

function askedInSentence(sentence: string): number | null {
  const asks = ASKS.test(sentence) || /^\W*have\s/i.test(sentence);
  if (!asks && COMPANY.test(sentence)) return null;
  const found = mentions(sentence).filter((mention) => !isOptional(sentence, mention));
  if (found.length === 0) return null;
  const listed = LISTED.test(sentence.slice(0, found[0].start)) && CONTINUES.test(sentence.slice(found[0].end));
  return asks || listed || EXPERIENCE.test(sentence) ? combined(sentence, found) : null;
}

/** ` java spring boot `, to look for a skill as whole words. */
const asWords = (text: string) => ` ${skillKey(text)} `;

/** The years the profile says for a skill the line is about; the most when it names several. */
function skillYearsFor(requirement: RequirementAnswer, skillYears: ReadonlyMap<string, number>): { skill: string; years: number } | null {
  const about = requirement.skill ? skillKey(requirement.skill) : "";
  const line = asWords(requirement.text);
  let best: { skill: string; years: number } | null = null;
  for (const [skill, years] of skillYears) {
    const key = skillKey(skill);
    // "Go" or "R" in a line may be a word of it: only the skill the line is about counts then.
    if (key && (key === about || (key.length > 2 && line.includes(` ${key} `))) && (best === null || years > best.years)) best = { skill, years };
  }
  return best;
}

const counted = (years: number) => `${years} ${years === 1 ? "year" : "years"}`;

/** What withYears writes as evidence ends so: "17 months of relevant work (asks for 5 years)". */
const SHORT_OF_YEARS = /\(asks for \d+(?:\.\d+)? years?\)$/;

/** Whether withYears is what brought a requirement down: too few years, rather than something the profile doesn't mention. */
export const shortOfYears = (evidence: string | null | undefined) => SHORT_OF_YEARS.test(evidence ?? "");

/**
 * The answers with the requirements about years judged by what the profile
 * has: the years it gives for the skill the line is about, else its months of
 * relevant work. It only ever lowers them, with the figures as evidence.
 * Nothing changes while the relevant months aren't known.
 */
export function withYears(answers: FactorAnswers, have: { relevantMonths: number | null; skillYears: ReadonlyMap<string, number> }): FactorAnswers {
  const { relevantMonths, skillYears } = have;
  if (relevantMonths === null) return answers;
  const requirements = answers.requirements.map((requirement): RequirementAnswer => {
    if (!requirement.covered && requirement.partial !== true) return requirement;
    const asked = yearsInLine(requirement.text);
    if (!asked) return requirement;
    const own = skillYearsFor(requirement, skillYears);
    const ratio = (own ? own.years : relevantMonths / 12) / asked;
    if (ratio >= 1) return requirement;
    const partial = ratio >= PARTLY_FROM;
    const { text, mustHave, skill } = requirement;
    const shown = own ? `${counted(own.years)} with ${own.skill}` : relevantMonths === 1 ? "1 month of relevant work" : `${relevantMonths} months of relevant work`;
    return { text, mustHave, covered: false, evidence: `${shown} (asks for ${counted(asked)})`, ...(skill === undefined ? {} : { skill }), ...(partial ? { partial } : {}) };
  });
  return { ...answers, requirements };
}

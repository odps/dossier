import type { Extracted, Unit } from "@/lib/application-data";
import { citationText } from "@/lib/citation";
import { hasNuance, isOutright, isUnmentionable, splitFacts, TOOL_LIKE, type FactLimit } from "@/lib/ai/fact-limits";
import { experienceMonths, factTexts, formatDateRange, formatMonthYear, languageLevelLabel, skillLevelLine, type ProfileData } from "@/lib/profile";

// The fact guard (E6-6, PRD §7, §12 "zero invented facts"): after each
// generation, the names, numbers, percentages, years, credentials and the
// posting's own requirements in the text are checked. What can't be backed is
// stored with the unit and shown as "check this" (E8-3).
//
// The profile is the ground truth: the candidate's own words, facts and
// years. The posting is context only. It may be named (its company, place,
// products, salary) but it never backs a claim about the candidate: a
// requirement it asks for ("Kubernetes", "stakeholder management") that the
// text claims without the profile showing it is flagged as unsupported, the
// strongest flag, unless the sentence says it's a gap ("not yet", "aún no").
// Deterministic and fast: word lists and lookups, accents folded, English and
// Spanish words, no model.
//
// (Xperia fork) The candidate's facts can also limit what's said of them
// (fact-limits.ts): what they don't have backs nothing, and what they only
// used in a proof of concept is flagged when the text leaves that out.

const NUMBER_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17,
  eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, hundred: 100,
  // Spanish, folded. Not "once" (11), which is an English word too.
  uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10,
  doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19,
  veinte: 20, treinta: 30, cuarenta: 40, cincuenta: 50, cien: 100,
};

const MONTHS_AND_DAYS = new Set(
  [
    "january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december",
    "jan", "feb", "mar", "apr", "jun", "jul", "aug", "sep", "sept", "oct", "nov", "dec",
    "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday",
    // Spanish, folded: capitalised at a line's start or in dates ("Marzo de 2021").
    "enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "setiembre", "octubre", "noviembre", "diciembre",
    "ene", "abr", "ago", "dic",
    "lunes", "martes", "miercoles", "jueves", "viernes", "sabado", "domingo",
  ],
);

// Capitalised mid-sentence, but not names: "I" and its forms, and forms of address.
const NOT_NAMES = new Set([
  "i", "i'm", "i’m", "i've", "i’ve", "i'd", "i’d", "i'll", "i’ll", "ok",
  "ud", "uds", "vd", "vds", "usted", "ustedes", "sr", "sra", "srta", "sres", "sras", "dr", "dra", "don", "dona",
]);

// Credentials said in words rather than as an acronym, in English, Spanish and a few more.
const CREDENTIAL =
  /(?<![\p{L}])(certified|certification|certificate|licensed|license|licence|accredited|chartered|certificad[oa]s?|certificaci[oó]n(?:es)?|acreditad[oa]s?|colegiad[oa]s?|homologad[oa]s?|titulad[oa]s?|licenciad[oa]s?|certifi[ée]e?s?|zertifiziert[a-z]*)(?![\p{L}])/giu;

// A sentence that says the candidate doesn't have something yet: naming a requirement there is honest.
const GAP_CUES =
  /(?<![\p{L}])(?:not|never|yet|lack\w*|learn\w*|new to|no (?:direct |hands-on |professional |formal )?experience|without (?:direct |hands-on |professional |formal )?experience|aun no|todavia|nunca|no (?:he|tengo|cuento|domino|conozco|trabaje)|sin experiencia|aprend\w*|desconoc\w*)(?![\p{L}])|n['’]t(?![\p{L}])/iu;

// Words a term is made of that say nothing on their own.
const STOP_WORDS = new Set([
  "a", "an", "the", "of", "and", "or", "in", "on", "for", "with", "to", "at", "by", "as", "is", "are", "be",
  "el", "la", "los", "las", "un", "una", "de", "del", "y", "o", "e", "en", "con", "para", "por", "al", "que",
]);

// Several words for one thing, folded, as one token.
const PHRASES: [RegExp, string][] = [
  [/\bmachine learning\b|\baprendizaje automatico\b/g, "ml"],
  [/\bartificial intelligence\b|\binteligencia artificial\b/g, "ai"],
  [/\bamazon web services\b/g, "aws"],
  [/\bgoogle cloud(?: platform)?\b/g, "gcp"],
  [/\buser experience\b|\bexperiencia de usuario\b/g, "ux"],
  [/\buser interface\b|\binterfaz de usuario\b/g, "ui"],
];

// Short and long names for one tool, folded: the posting's "JavaScript" is backed by the profile's "JS".
const ALIASES: Record<string, string> = {
  js: "javascript", ecmascript: "javascript", ts: "typescript", k8s: "kubernetes", postgres: "postgresql",
  golang: "go", nodejs: "node", "node.js": "node", reactjs: "react", "react.js": "react", vuejs: "vue", "vue.js": "vue",
  ia: "ai", py: "python",
};

/** Lowercase, without accents: "Gestión" and "gestion" are one word. */
const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** One word's canonical form: its alias, and without a plural "s". */
function canonical(word: string): string {
  const alias = ALIASES[word] ?? word;
  return alias.length > 3 && /[^s]s$/.test(alias) && !/(?:ss|us|is)$/.test(alias) ? alias.slice(0, -1) : alias;
}

const WORD = /[\p{L}\p{N}][\p{L}\p{N}&'’.+#/-]*/gu;

/** A text's words, folded and canonical, multi-word names joined, trailing marks off. */
function tokens(text: string): string[] {
  let folded = fold(text);
  for (const [phrase, token] of PHRASES) folded = folded.replace(phrase, token);
  return (folded.match(WORD) ?? []).map((word) => canonical(trimEnd(word, ".'’/-")));
}

/** A number as people write it: "4,000+", "4 000", "120k", "30%", "2.5", "12". */
const NUMBER = /(?<![\p{L}\p{N}])(\d{1,3}(?:[,.\u00A0\u202F ]\d{3})+|\d+(?:[.,]\d+)?)\s*(k|m)?%?(?![\p{L}\p{N}])/giu;

/** A number's value, whatever its formatting: "4,000+" and "4000" are the same. */
function numberValue(digits: string, suffix: string | undefined): number {
  const thousands = /^\d{1,3}(?:[,.\u00A0\u202F ]\d{3})+$/.test(digits);
  const value = thousands ? Number(digits.replace(/[^\d]/g, "")) : Number(digits.replace(",", "."));
  const scale = suffix?.toLowerCase() === "k" ? 1_000 : suffix?.toLowerCase() === "m" ? 1_000_000 : 1;
  return value * scale;
}

function numbersIn(text: string): { raw: string; value: number }[] {
  const found = [...text.matchAll(NUMBER)].map((match) => ({ raw: match[0].trim(), value: numberValue(match[1], match[2]) }));
  for (const match of text.matchAll(/[\p{L}]+/gu)) {
    const value = NUMBER_WORDS[fold(match[0])];
    if (value !== undefined) found.push({ raw: match[0], value });
  }
  return found;
}

/** Text that backs or explains: as written (`raw`), folded (`text`), its words and numbers. */
type Backing = { raw: string; text: string; words: Set<string>; numbers: Set<number> };

function backing(parts: readonly string[]): Backing {
  const joined = parts.filter(Boolean).join("\n");
  const text = fold(joined);
  const words = new Set<string>();
  for (const match of text.match(WORD) ?? []) {
    const word = trimEnd(match, ".'’/-");
    words.add(word);
    words.add(canonical(word));
  }
  for (const token of tokens(joined)) words.add(token);
  return { raw: joined, text, words, numbers: new Set(numbersIn(joined).map((number) => number.value)) };
}

/**
 * Something the posting asks for: as it wrote it, and its content words. A
 * short one ("IT", "Go", "R") is matched as written, capitals and all, so
 * "it" and "go" in a sentence aren't claims.
 */
type Asked = { term: string; words: string[]; exact?: RegExp };

/**
 * Everything a claim may be backed by (the profile, `text`, `words`,
 * `numbers`), what may be named without being a claim (`context`: the
 * posting, an email), and what the posting asks for (`asked`), which only
 * the profile can back. The numbers its requirements give (`askedNumbers`,
 * "5+ years") are claims too when the text gives them.
 */
export type FactSources = Backing & {
  context?: Backing;
  asked?: Asked[];
  askedNumbers?: Set<number>;
  /** (Xperia fork) The profile's facts that limit it: what it never claims, and what it only claims with its nuance (fact-limits.ts). */
  limits?: FactLimit[];
  /** (Xperia fork) Years of paid work, which back a sentence about years in general, never a number on its own. */
  years?: number;
  /** (Xperia fork) The profile's skills, which years in general say nothing about. */
  skills?: Asked[];
  /** (Xperia fork) Its employers and schools, folded: naming one says nothing about a skill. */
  places?: string;
};

/** Sources from plain text: everything in `parts` backs claims, everything in `context` may be named. */
export function factSources(parts: string[], context: string[] = []): FactSources {
  return { ...backing(parts), ...(context.length > 0 ? { context: backing(context) } : {}) };
}

/** The same sources with more that may be named, such as the email a reply answers. */
export function withContext(sources: FactSources, context: string[]): FactSources {
  return { ...sources, context: backing([sources.context?.text ?? "", ...context]) };
}

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A term the posting asks for, unless it's empty or only stop words. */
function asked(term: string): Asked | null {
  const trimmed = term.trim();
  const words = tokens(trimmed).filter((word) => !STOP_WORDS.has(word) && (word.length > 1 || trimmed.length === 1));
  if (words.length === 0 || NOT_TERMS.has(fold(trimmed))) return null;
  const short = /^[\p{L}\p{N}+#.]{1,4}$/u.test(trimmed);
  return { term: trimmed, words, ...(short ? { exact: new RegExp(`(?<![\\p{L}\\p{N}])${escaped(trimmed)}(?![\\p{L}\\p{N}])`, "u") } : {}) };
}

/** Tool-like at a glance, but not tools. */
const NOT_TERMS = new Set(["e.g", "i.e", "etc", "p.ej", "ej"]);

/** What the posting asks for, from its requirements: their skills, languages and tool-like words. */
export function askedTerms(requirements: Extracted["requirements"]): Asked[] {
  const found = new Map<string, Asked>();
  const add = (term: string | null) => {
    const entry = term ? asked(term) : null;
    if (entry && !found.has(entry.words.join(" "))) found.set(entry.words.join(" "), entry);
  };
  for (const requirement of requirements) {
    add(requirement.skill);
    add(requirement.language);
    for (const word of requirement.text.match(WORD) ?? []) {
      const trimmed = trimEnd(word, ".'’,;:)/-");
      if (TOOL_LIKE.test(trimmed)) add(trimmed);
    }
  }
  return [...found.values()];
}

/** The profile as fact sources, without its facts, which may limit it. */
function profileParts(profile: ProfileData): string[] {
  const { basics } = profile;
  return [
    basics.name, basics.headline, basics.city, basics.country, basics.summary,
    // With how well and how long, when the user said (Xperia fork): the prompt has them too.
    ...profile.skills.map((skill) => `${skill.name} ${skillLevelLine(skill)}`.trim()),
    ...profile.languages.map((language) => `${language.name} ${languageLevelLabel(language.level)}`),
    // Bullets without their **bold** marks (#368).
    ...profile.experience.flatMap((entry) => [entry.role, entry.company, entry.location, entry.descriptor, formatDateRange(entry), citationText(entry.bullets)]),
    ...profile.projects.flatMap((entry) => [entry.name, entry.link, formatDateRange(entry), citationText(entry.bullets)]),
    ...profile.education.flatMap((entry) => [entry.degree, entry.school, formatDateRange(entry), entry.notes]),
    // So does what they're certified in, by whom and when (#293).
    ...profile.certifications.flatMap((entry) => [
      entry.name,
      entry.issuer,
      formatMonthYear(entry.year, entry.month),
      formatMonthYear(entry.expiryYear, entry.expiryMonth),
    ]),
    // The candidate's own citations back what's said about their work (#218).
    ...profile.publications.map((entry) => citationText(entry.citation)),
    // So do the sections they made (#298).
    ...profile.customSections.flatMap((section) => [
      section.title,
      ...section.items.flatMap((item) => [citationText(item.title), item.subtitle, formatDateRange(item), item.details]),
    ]),
    ...profile.references.flatMap((reference) => [reference.name, reference.relation, reference.company]),
  ];
}

/** (Xperia fork) Whether the source shows all of a term. */
const shows = (source: Backing, term: Asked) => (term.exact?.test(source.raw) ?? false) || term.words.every((word) => source.words.has(word));

/**
 * (Xperia fork) The limits that hold for this profile, with only the terms
 * they hold for. The profile's own employers, schools and projects are never
 * one: "a project at Northwind, not in a job" is about the project. What the
 * candidate says they lack gives way to a profile that shows it ("no
 * production experience with Python" doesn't take Python away), unless they
 * asked never to name it; and a personal project mentioned in passing limits
 * nothing a job shows.
 */
function boundLimits(limits: readonly FactLimit[], profile: ProfileData, source: Backing, facts: readonly string[]): FactLimit[] {
  const places = [profile.basics.name, profile.basics.city, profile.basics.country, ...profile.experience.map((entry) => entry.company), ...profile.education.map((entry) => entry.school)].filter(Boolean).map((name) => new Set(tokens(name)));
  const projects = new Set(profile.projects.map((entry) => tokens(entry.name).join(" ")));
  const skills = new Map(profile.skills.map((skill) => [skill.id, skill.name]));
  const work = backing([...profile.experience.flatMap((entry) => [entry.role, citationText(entry.bullets), ...entry.skillIds.flatMap((id) => skills.get(id) ?? [])]), ...facts]);
  return limits.flatMap((limit) => {
    const terms = limit.terms.filter((name) => {
      const term = asked(name);
      if (!term || projects.has(term.words.join(" ")) || places.some((place) => term.words.every((word) => place.has(word)))) return false;
      if (limit.kind === "never") return isUnmentionable(limit) || !shows(source, term);
      return isOutright(limit) || !shows(work, term);
    });
    return terms.length > 0 ? [{ ...limit, terms }] : [];
  });
}

/**
 * The profile as fact sources, with the posting (and what was read from it)
 * as context, and its requirements as what only the profile can back.
 * `facts` are what the candidate tells the AI for this application (APP-15): true, like the profile.
 */
export function sourcesFor(profile: ProfileData, extracted: Extracted | null, posting: string, experienceYears?: number, facts: string[] = []): FactSources {
  // What the candidate says about themselves backs claims like the rest (PRO-14), but for what limits them (Xperia fork).
  const said = splitFacts([...factTexts(profile.facts), ...facts], profile.skills.map((skill) => skill.name), profile.experience.map((entry) => entry.company));
  const source = backing([...profileParts(profile), ...said.facts, ...said.limits.filter((limit) => limit.kind === "qualified").map((limit) => limit.sentence)]);
  const limits = boundLimits(said.limits, profile, source, said.facts);
  const requirements = extracted?.requirements ?? [];
  const identity = extracted ? [extracted.title, extracted.company, extracted.role, extracted.location, extracted.mode, extracted.salary].filter(Boolean).join(" ") : "";
  return {
    ...source,
    ...(limits.length > 0 ? { limits } : {}),
    ...(experienceYears === undefined ? {} : { years: experienceYears }),
    skills: profile.skills.flatMap((skill) => asked(skill.name) ?? []),
    places: fold([...profile.experience.map((entry) => entry.company), ...profile.education.map((entry) => entry.school)].join("\n")),
    context: backing([identity, posting]),
    asked: askedTerms(requirements),
    askedNumbers: new Set(requirements.flatMap((requirement) => [...numbersIn(requirement.text).map((number) => number.value), ...(requirement.years === null ? [] : [requirement.years])])),
  };
}

/** `word` without any of `marks` at its end: a loop, as a pattern would be slow on a long run of them inside a word. */
function trimEnd(word: string, marks: string): string {
  let end = word.length;
  while (end > 0 && marks.includes(word[end - 1])) end--;
  return word.slice(0, end);
}

const OPENING_MARKS = "¿¡\"“‘«([";

/** Where sentences start: capitals there are grammar, not names. Opening marks ("¿", "«") don't count. */
function sentenceStarts(text: string): Set<number> {
  const starts = new Set<number>();
  const add = (index: number) => {
    let at = index;
    while (at < text.length && (OPENING_MARKS.includes(text[at]) || text[at] === " ")) at++;
    starts.add(at);
  };
  add(/^\s*(?:[-*•·]\s+)?/.exec(text)![0].length);
  // Trimmed: blank lines at the end, which models sometimes write by the thousand, would make this search slow.
  for (const match of text.trimEnd().matchAll(/(?:[.!?:;]["”’»)]?\s+|\n)\s*(?:[-*•·]\s+)?(?=\S)/g)) add(match.index + match[0].length);
  return starts;
}

/** The text's sentences, for gap cues: split at full stops and line ends. */
function sentencesOf(text: string): string[] {
  return text.trimEnd().split(/(?<=[.!?])\s+|\n+/).filter((sentence) => sentence.trim());
}

/** Whether the profile backs a word: as written, as its alias, or inside a longer name ("Delft" in "TU Delft"). */
function backs(source: Backing, word: string): boolean {
  const folded = fold(word);
  return source.words.has(folded) || source.words.has(canonical(folded)) || source.text.includes(folded);
}

/** Whether the profile backs a term the posting asks for: every word of a one-word term, at least half of a longer one's. */
function backsTerm(source: Backing, term: Asked): boolean {
  // A short one as written ("IT", not "it"), or by its long name ("JS" for "JavaScript").
  if (term.exact) return term.exact.test(source.raw) || (ALIASES[fold(term.term)] !== undefined && source.words.has(term.words[0]));
  const backed = term.words.filter((word) => source.words.has(word)).length;
  return term.words.length === 1 ? backed === 1 : backed >= Math.ceil(term.words.length / 2);
}

/** Whether `words` holds `term`'s words in a row, stop words aside. */
function holds(words: readonly string[], term: Asked): boolean {
  const content = words.filter((word) => !STOP_WORDS.has(word));
  outer: for (let index = 0; index + term.words.length <= content.length; index++) {
    for (let offset = 0; offset < term.words.length; offset++) if (content[index + offset] !== term.words[offset]) continue outer;
    return true;
  }
  return false;
}

/** (Xperia fork) Whether a sentence, with its words as `words`, names a term. */
const names = (sentence: string, words: readonly string[], term: Asked) => (term.exact ? term.exact.test(sentence) : holds(words, term));

/** (Xperia fork) Whether a text names something, whatever its case or short name ("K8s" is Kubernetes). */
export function mentions(text: string, name: string): boolean {
  const term = asked(name);
  return term !== null && names(text, tokens(text), term);
}

const YEARS = /\b(?:years?|anos?)\b/;

/**
 * (Xperia fork) Whether every sentence with this number is about years of
 * work in general, which the profile adds up to: not years of a skill, an
 * acronym ("4 years of AI") or something the posting asks for.
 */
function aboutYearsOfWork(raw: string, text: string, sources: FactSources): boolean {
  return sentencesOf(text)
    .filter((sentence) => sentence.includes(raw))
    .every((sentence) => {
      const words = tokens(sentence);
      const acronyms = sentence.match(/\p{Lu}[\p{L}\p{N}&+#-]*\p{Lu}[\p{L}\p{N}&+#-]*/gu) ?? [];
      return (
        YEARS.test(fold(sentence)) &&
        ![...(sources.skills ?? []), ...(sources.asked ?? [])].some((term) => names(sentence, words, term)) &&
        acronyms.every((word) => sources.places?.includes(fold(word)))
      );
    });
}

/** What a check found: everything to check, and of those, what the posting asks for and the profile doesn't show. */
export type FactCheck = {
  unverified: string[];
  unsupported: string[];
  /** (Xperia fork) What's claimed without the nuance its fact gives it ("only in a proof of concept"); missing when there's none. */
  qualified?: string[];
};

/**
 * What in `text` the sources don't back, in order, once each: names and
 * acronyms, numbers (including years and percentages), credentials, then the
 * posting's requirements the text claims (`unsupported`, also in `unverified`).
 * `role` checks the job's own title too, for a headline that claims it.
 * (Xperia fork) `outsideWork` is a part that isn't about a job, such as a
 * project's, where "only in a project of mine" goes without saying.
 */
export function checkFacts(text: string, sources: FactSources, { role = false, outsideWork = false }: { role?: boolean; outsideWork?: boolean } = {}): FactCheck {
  const flags: string[] = [];
  const unsupported: string[] = [];
  const flag = (value: string, strong = false) => {
    if (!flags.some((entry) => fold(entry) === fold(value))) flags.push(value);
    if (strong && !unsupported.some((entry) => fold(entry) === fold(value))) unsupported.push(value);
  };
  const askedTerms = (sources.asked ?? []).filter((term) => !backsTerm(sources, term));
  const limits = (sources.limits ?? []).map((limit) => ({ limit, terms: limit.terms.flatMap((term) => asked(term) ?? []) }));
  const never = limits.filter(({ limit }) => limit.kind === "never");
  const askedWords = new Set([...askedTerms, ...never.flatMap(({ terms }) => terms)].flatMap((term) => term.words));
  // A headline's "Senior Kubernetes Engineer" is a claim even though the posting's title says it.
  const context = role ? null : sources.context;

  // Names: capitalised words that don't start a sentence, and acronyms anywhere.
  const starts = sentenceStarts(text);
  for (const match of text.matchAll(/[\p{Lu}][\p{L}\p{N}&'’+#-]*/gu)) {
    const word = trimEnd(match[0].replace(/['’]s$/, ""), "-'’");
    const lower = fold(word);
    // Two capitals or more (PhD, MBA, UX) mark an acronym or credential, even at a sentence's start.
    const acronym = (word.match(/\p{Lu}/gu)?.length ?? 0) >= 2;
    if (starts.has(match.index) && !acronym) continue;
    if (NOT_NAMES.has(lower) || MONTHS_AND_DAYS.has(lower)) continue;
    if (backs(sources, word)) continue;
    // What the posting asks for is checked below, with its gap cues.
    if (askedWords.has(canonical(lower))) continue;
    if (context && backs(context, word)) continue;
    flag(word);
  }

  // Numbers, years and percentages, however they're formatted. The posting's own
  // (its salary, its days in the office) may be named, but not the ones it asks for.
  for (const number of numbersIn(text)) {
    if (sources.numbers.has(number.value)) continue;
    if (number.value === sources.years && aboutYearsOfWork(number.raw, text, sources)) continue;
    // "one of the…", "a single…" aren't claims.
    if (/^\p{L}+$/u.test(number.raw) && number.value <= 2) continue;
    if (context?.numbers.has(number.value) && !sources.askedNumbers?.has(number.value)) continue;
    flag(number.raw);
  }

  // Credentials in words: "certified", "licensed", "colegiado"… backed only by the profile.
  for (const match of text.matchAll(CREDENTIAL)) {
    if (!sources.text.includes(fold(match[1]).slice(0, 7))) flag(match[1]);
  }

  // What the posting asks for, claimed without the profile showing it, outside sentences that admit a gap.
  if (askedTerms.length > 0) {
    for (const sentence of sentencesOf(text)) {
      if (GAP_CUES.test(fold(sentence))) continue;
      const words = tokens(sentence);
      for (const term of askedTerms) if (term.exact ? term.exact.test(sentence) : holds(words, term)) flag(term.term, true);
    }
  }
  if (limits.length === 0) return { unverified: flags, unsupported };

  // (Xperia fork) What the candidate's own facts rule out, and what they only allow with its nuance, said there or right beside it.
  const sentences = sentencesOf(text).map((sentence) => ({ sentence, words: tokens(sentence), gap: GAP_CUES.test(fold(sentence)), nuance: hasNuance(sentence) }));
  for (const { limit, terms } of never) {
    const always = isUnmentionable(limit);
    for (const term of terms) if (sentences.some((entry) => (always || !entry.gap) && names(entry.sentence, entry.words, term))) flag(term.term, true);
  }
  const qualified: string[] = [];
  if (!outsideWork) {
    for (const { limit, terms } of limits) {
      if (limit.kind !== "qualified") continue;
      for (const term of terms) {
        const bare = sentences.some((entry, index) => names(entry.sentence, entry.words, term) && !entry.gap && ![sentences[index - 1], entry, sentences[index + 1]].some((near) => near?.nuance));
        if (bare && !qualified.some((entry) => fold(entry) === fold(term.term))) qualified.push(term.term);
      }
    }
  }
  return { unverified: flags, unsupported, ...(qualified.length > 0 ? { qualified } : {}) };
}

/**
 * (Xperia fork) The names, numbers, skills and credentials `before` gives and
 * `after` doesn't, so an edit meant for the style can't drop one unseen.
 */
export function lostFacts(before: string, after: string, sources: FactSources): string[] {
  const lost: string[] = [];
  const add = (value: string) => {
    if (!lost.some((entry) => fold(entry) === fold(value))) lost.push(value);
  };
  const folded = fold(after);
  const words = tokens(after);
  const kept = new Set(words);
  const starts = sentenceStarts(before);
  for (const match of before.matchAll(/[\p{Lu}][\p{L}\p{N}&'’+#-]*/gu)) {
    const word = trimEnd(match[0].replace(/['’]s$/, ""), "-'’");
    const lower = fold(word);
    const acronym = (word.match(/\p{Lu}/gu)?.length ?? 0) >= 2;
    if ((starts.has(match.index) && !acronym) || NOT_NAMES.has(lower) || MONTHS_AND_DAYS.has(lower)) continue;
    if (!kept.has(canonical(lower)) && !folded.includes(lower)) add(word);
  }
  const numbers = new Set(numbersIn(after).map((number) => number.value));
  for (const number of numbersIn(before)) {
    if (/^\p{L}+$/u.test(number.raw) && number.value <= 2) continue;
    if (!numbers.has(number.value)) add(number.raw);
  }
  for (const match of before.matchAll(CREDENTIAL)) if (!folded.includes(fold(match[1]).slice(0, 7))) add(match[1]);
  const named = [...(sources.skills ?? []), ...(sources.asked ?? []), ...(sources.limits ?? []).flatMap((limit) => limit.terms.flatMap((term) => asked(term) ?? []))];
  const wordsBefore = tokens(before);
  for (const term of named) if (names(before, wordsBefore, term) && !names(after, words, term)) add(term.term);
  return lost;
}

/** What in `text` the sources don't back (see checkFacts), as one list. */
export function unverifiedFacts(text: string, sources: FactSources): string[] {
  return checkFacts(text, sources).unverified;
}

/** Units the guard doesn't read: built from the profile in code (skills, languages), or the letter's sign-off. */
const UNCHECKED = ["skills", "languages", "sign-off"];

/** (Xperia fork) How a unit is checked: a headline claims the job's title, and a project's or a degree's part isn't about a job. */
export const checkUnit = (unitId: string, text: string, sources: FactSources): FactCheck =>
  checkFacts(text, sources, { role: unitId === "headline", outsideWork: /^(?:project|education|custom-\w+):/.test(unitId) });

/**
 * Checks each unit and notes what couldn't be backed on the unit itself:
 * `unverified`, and `unsupported` for what the posting asks for that the
 * profile doesn't show. Units built from the profile in code aren't checked.
 */
export function guardUnits(units: Unit[], sources: FactSources): Unit[] {
  return units.map(({ id, label, text, serves }) => {
    // Which requirements it serves (E30-4) stays; a new guard replaces an old one.
    const unit = { id, label, text, ...(serves ? { serves } : {}) };
    if (UNCHECKED.includes(id)) return unit;
    const check = checkUnit(id, text, sources);
    const { unsupported } = check;
    // What's missing its nuance is to check too (Xperia fork).
    const unverified = [...new Set([...check.unverified, ...(check.qualified ?? [])])];
    return unverified.length > 0 ? { ...unit, unverified, ...(unsupported.length > 0 ? { unsupported } : {}) } : unit;
  });
}

/** The sources for checking a generation for this profile and posting, and the facts given for the application (APP-15). */
export function guardSources(
  profile: ProfileData,
  extracted: Extracted | null,
  posting: string,
  facts: string[] = [],
  today = new Date(),
): FactSources {
  return sourcesFor(profile, extracted, posting, Math.floor(experienceMonths(profile, today) / 12), facts);
}

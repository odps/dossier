import { countryNames } from "@/lib/job-search/countries";
import { linkKey } from "@/lib/job-search/search";

// The same job on several portals (E22-6, #392): careful matching in four
// layers, cheapest first, never AI. A wrong merge hides a job from the user,
// which is worse than a duplicate, so two postings from different cities or
// companies, or for different levels, are never the same job.

/** What a posting is compared by, stored on it (Posting.match*) so a new one is matched with one query. */
type MatchKeys = { link: string; company: string; title: string; city: string; /** (Xperia fork) The place's first words, also when they aren't a city: "Spain" twice is one place. */ where: string };

const LEGAL_FORMS = new Set([
  "gmbh", "ag", "se", "kg", "kgaa", "ug", "ohg", "ev", "mbh", "co", "cie",
  "inc", "incorporated", "llc", "llp", "lp", "ltd", "limited", "plc", "corp", "corporation", "company",
  "bv", "nv", "vof", "sa", "sas", "sarl", "srl", "spa", "sl", "sau", "oy", "oyj", "ab", "as", "asa", "aps", "pty", "pte", "kk",
  // Spain: S.L., S.L.U., S.A.U., S.L.L., S.C.P., S.L.N.E., C.B.
  "slu", "sll", "slne", "scp", "cb",
  "group", "holding", "holdings",
]);

/** Gender tags on titles: "(m/w/d)", "(f/m/x)", "(all genders)", "m/f/d", "(h/f)". */
const GENDER_TAGS = /\(\s*(?:[mwfdxhn]\s*[/|,]\s*){1,3}[mwfdxhn]\s*\)|\b(?:[mwfdxhn]\s*\/\s*){1,3}[mwfdxhn]\b|\(\s*all\s+genders?\s*\)|\(\s*gn\s*\)|\*\s*in\b/gi;

/** Words that say a level: postings for different levels are different jobs. */
const LEVEL_WORDS = new Set([
  "intern", "internship", "trainee", "praktikum", "praktikant", "praktikantin", "werkstudent", "werkstudentin", "working", "student", "apprentice", "ausbildung",
  "junior", "jr", "entry", "graduate", "associate", "einsteiger",
  "mid", "intermediate",
  "senior", "sr", "lead", "principal", "staff", "head", "director", "chief", "vp", "manager", "teamleiter", "leiter",
  // Spanish, accents dropped: "becario", "prácticas", "júnior", "sénior", "jefe de", "director/a".
  "becario", "becaria", "practicas", "responsable", "jefe", "jefa", "directora",
]);

const words = (value: string) =>
  value
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLocaleLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .split(" ")
    .filter(Boolean);

/**
 * "Zalando SE", "Acme GmbH & Co. KG", "Acme, S.L.U." and "zalando", "acme":
 * legal forms at the end and punctuation drop out. A legal form written
 * with dots ("S.L.", "S. A. U.") is its letters run together first.
 */
export function companyKey(company: string): string {
  const list = words(company);
  // Single letters at the end are one abbreviation: "acme s l u" is "acme slu".
  let letters = 0;
  while (letters < list.length - 1 && list[list.length - 1 - letters].length === 1) letters++;
  if (letters >= 2) list.push(list.splice(list.length - letters).join(""));
  while (list.length > 1 && (LEGAL_FORMS.has(list.at(-1)!) || list.at(-1) === "and")) list.pop();
  return list.join(" ");
}

/** "Senior Frontend Engineer (m/w/d)" and "Senior Frontend Engineer" are one title. */
export function titleKey(title: string): string {
  return words(title.replace(GENDER_TAGS, " ")).join(" ");
}

/** The words of a place's parts, "Paterna, Valencia" or "Madrid; Barcelona", without postcodes. */
const placeParts = (place: string): string[] =>
  place.split(/[,;/•|(]| - /).map((part) =>
    words(part)
      .filter((word) => !/^\d+$/.test(word))
      .join(" "),
  );

/** (Xperia fork) How postings write where the work is done, which isn't a city. */
const NO_PLACE = new Set(["remote", "fully remote", "remote only", "remoto", "remota", "en remoto", "100 remoto", "full remote", "home based", "home office", "homeoffice", "teletrabajo", "work from home", "anywhere", "worldwide", "hybrid", "hibrido", "hibrida", "onsite", "on site", "presencial"]);

/** Whether a place's part names a city rather than a whole country or "Remote". */
const isCity = (part: string) => part !== "" && !NO_PLACE.has(part) && !countryNames().has(part);

/**
 * "10115 Berlin, Germany", "Berlin / Hybrid" and "Berlin" are one city: the
 * place's first part, without postcodes. (Xperia fork) "Spain", "Remote" and
 * "Home based - Spain" name none.
 */
export function cityKey(place: string): string {
  const first = placeParts(place)[0] ?? "";
  return isCity(first) ? first : "";
}

/**
 * (Xperia fork) Whether two places may be the same one: they share a part
 * that's a city, or one of them names none.
 */
export function compatiblePlaces(a: string, b: string): boolean {
  // Two letters are a state ("San Francisco, CA"), which many cities share.
  const [one, other] = [a, b].map((place) => placeParts(place).filter((part) => isCity(part) && part.length > 2));
  return one.length === 0 || other.length === 0 || one.some((part) => other.includes(part));
}

/** Job boards and search engines: a link to one of these isn't the employer's own. */
const BOARDS = new Set([
  "linkedin", "indeed", "stepstone", "glassdoor", "monster", "xing", "adzuna", "jooble", "ziprecruiter", "careerjet", "kununu",
  "welcometothejungle", "arbeitsagentur", "freehire", "simplyhired", "jobware", "dice", "wellfound", "otta", "google", "bing",
]);

/** Whether a link goes to a job board rather than the employer (its careers site or applicant system). */
export function isBoardLink(url: string): boolean {
  try {
    const labels = new URL(url).hostname.toLowerCase().split(".");
    return labels.slice(0, -1).some((label) => BOARDS.has(label));
  } catch {
    return false;
  }
}

/** The level words in a title. */
export function levelsOf(title: string): string {
  return words(title)
    .filter((word) => LEVEL_WORDS.has(word))
    .toSorted()
    .join(" ");
}

function matchKeys(posting: { url: string; company: string; title: string; place: string }): MatchKeys {
  return { link: linkKey(posting.url), company: companyKey(posting.company), title: titleKey(posting.title), city: cityKey(posting.place), where: placeParts(posting.place)[0] ?? "" };
}

/** How much two texts share, from 0 to 1: the overlap of their three-word runs. */
export function textOverlap(a: string, b: string): number {
  const runs = (text: string) => {
    const list = words(text.slice(0, 4000));
    const set = new Set<string>();
    for (let index = 0; index + 2 < list.length; index++) set.add(`${list[index]} ${list[index + 1]} ${list[index + 2]}`);
    return set;
  };
  const first = runs(a);
  const second = runs(b);
  if (first.size === 0 || second.size === 0) return 0;
  let shared = 0;
  for (const run of first) if (second.has(run)) shared++;
  return shared / Math.min(first.size, second.size);
}

/** Whether every word of the shorter title is in the other: "senior frontend engineer" and "senior frontend engineer react", not "senior backend engineer". */
export function titleWithin(a: string, b: string): boolean {
  const [shorter, longer] = [a, b].map((title) => new Set(title.split(" ").filter(Boolean))).toSorted((x, y) => x.size - y.size);
  if (shorter.size === 0) return false;
  for (const word of shorter) if (!longer.has(word)) return false;
  return true;
}

export type Comparable = { url: string; company: string; title: string; place: string; remote: boolean | null; description: string };

/**
 * Which layer says two postings are the same job, or null when none does
 * (layer 1, the same portal and id, is the posting's own key and never gets
 * here). Never across companies or cities, or between levels.
 */
export function sameJob(a: Comparable, b: Comparable): 2 | 3 | 4 | null {
  const one = matchKeys(a);
  const other = matchKeys(b);
  if (!one.company || one.company !== other.company) return null;
  if (one.city && other.city && one.city !== other.city) return null;
  if (levelsOf(a.title) !== levelsOf(b.title)) return null;
  // 2: the employer's own apply link, tracking parameters aside; with one title within the other, since some sites give every job one careers page.
  if (one.link && one.link === other.link && titleWithin(one.title, other.title)) return 2;
  // 3: the same title in the same city (or both remote, with no city; or both with the same words for where, such as "Spain").
  const sameCity = one.city ? one.city === other.city : !other.city && ((a.remote === true && b.remote === true) || (one.where !== "" && one.where === other.where));
  if (one.title && one.title === other.title && sameCity) return 3;
  // 4: one title within the other and mostly the same description, in the same city.
  if (sameCity && titleWithin(one.title, other.title) && a.description.length >= 200 && b.description.length >= 200 && textOverlap(a.description, b.description) >= 0.8) return 4;
  return null;
}

/** Less text than this is the start of a posting, not enough to tell two jobs apart. */
const MIN_COMPARABLE = 600;

/**
 * (Xperia fork) Whether two postings may be the same job under different
 * companies' names, such as an agency's and the employer's. Never merges
 * them: it's said, and the second isn't scored. Needs the same title, level
 * and place, and mostly the same text; a little less when one's text names
 * the other's company. Companies that share a name ("Allianz" and "Allianz
 * Technology") post different jobs from one template, so there the name says
 * nothing. The same company twice is sameJob's to say.
 */
export function maybeSameJob(a: Comparable, b: Comparable): boolean {
  if (!titleKey(a.title) || titleKey(a.title) !== titleKey(b.title) || levelsOf(a.title) !== levelsOf(b.title)) return false;
  const [one, other] = [companyKey(a.company), companyKey(b.company)];
  if (one === other || !compatiblePlaces(a.place, b.place)) return false;
  if (a.description.length < MIN_COMPARABLE || b.description.length < MIN_COMPARABLE) return false;
  const overlap = textOverlap(a.description, b.description);
  if (overlap >= 0.8) return true;
  const shareName = one.split(" ").some((word) => other.split(" ").includes(word));
  return overlap >= 0.7 && !shareName && (namesCompany(b.description, one) || namesCompany(a.description, other));
}

/** Whether a text names a company, as whole words; a name of one or two letters says nothing. */
const namesCompany = (text: string, company: string) => company.length >= 3 && ` ${words(text).join(" ")} `.includes(` ${company} `);

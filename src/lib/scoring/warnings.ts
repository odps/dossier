import type { FitWarning } from "./factors";
import type { ScoringPosting } from "./questions";

// (Xperia fork) What's worth knowing about a posting before applying: an
// agency, a contractor's job, pay below what's expected. Found in code, each
// with the words that say so; none changes the score. Careful rather than
// complete: anything doubtful gives no warning.

const DAY_MS = 86_400_000;
const OLD_DAYS = 60;
const MAX_QUOTE = 160;

const words = (pattern: string) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${pattern})(?![\\p{L}\\p{N}])`, "iu");

const sentencesOf = (text: string) => text.split(/(?<=[.!?;])\s+|\n+/).map((sentence) => sentence.replace(/\s+/g, " ").trim()).filter(Boolean);
const shortened = (text: string) => (text.length <= MAX_QUOTE ? text : `${text.slice(0, MAX_QUOTE - 1).trimEnd()}…`);

const CLIENT = words(
  "(?:para|en|de) nuestro cliente|nuestro cliente(?:,| es)|(?:uno|una) de nuestros clientes|para un cliente|our client(?:,| is (?:an?|the|one|looking|seeking|currently|hiring))|(?:on behalf of|hiring for|recruiting for) (?:a|our) client|join our client(?:['’]s|[,.]| in)|one of our clients,? (?:an?|is)|importante (?:empresa|compañía|multinacional|grupo)",
);
/** Staffing and recruitment firms, by how their name starts. */
const AGENCIES = words(
  "adecco|randstad|manpower(?:group)?|experis|michael page|page personnel|hays|robert walters|robert half|walters people|eurofirms|gi group|synergie|nortempo|kelly services|grupo crit|crit|temporing|iman temporing|flexiplan|lhh|spring professional|talent search people|catenon|hunty|jobgether|crossover",
);

const CONTRACTOR = words(
  "como autónom[oa]s?|(?:régimen|alta|cuota|contrato)\\s+(?:de\\s+)?autónom[oa]s?|autónom[oa]s?\\s*(?:/|o|u|or)\\s*freelance|freelance\\s*(?:/|o|u|or)\\s*autónom[oa]s?|contrato mercantil|(?:contrato|colaboración|modalidad)\\s+(?:de\\s+)?(?:freelance|b2b)|(?:as an?|como)\\s+freelancer?|b2b\\s+(?:contract|basis|agreement|engagement)|(?:freelance|contractor)\\s+(?:contract|basis|role|position|agreement|engagement|opportunity)|independent contractor|as an? contractor",
);
const CONTRACTOR_TITLE = words("freelancer?|contractor|autónom[oa]|b2b contract");

const HYBRID = words(
  "(?:modelo|modalidad|formato|trabajo|puesto|régimen)\\s+(?:de\\s+trabajo\\s+)?(?:100\\s*%\\s+)?(?:híbrid[oa]|presencial)|100\\s*%\\s+presencial|(?:hybrid|on-?site)\\s+(?:role|position|job|work|working|model|setup)|\\w+\\s+(?:days?|días?)\\s+(?:(?:a|per|por|a la|each|every)\\s+(?:week|semana)\\s+)?(?:(?:in|at|from|en|de)\\s+)?(?:(?:the|our|la|nuestra)\\s+)?(?:office|oficina|presencial(?:es)?)",
);
const REMOTE = words("100\\s*%\\s+(?:remoto|remote|teletrabajo)|(?:fully|completely|entirely)[ -]remote|remote[- ]first|(?:totalmente|completamente|íntegramente)\\s+(?:en\\s+)?remoto|teletrabajo\\s+(?:al\\s+)?100\\s*%|remoto\\s+(?:al\\s+)?100\\s*%");
const NOT = "no|not|sin|without|isn't|isn’t|never|nunca";
const NEGATED = words(NOT);
const REMOTE_TOO = words(`${NOT}|remot[oea]s?|remotely|teletrabajo`);

const FOR_LATER = "candidaturas? espontáneas?|(?:spontaneous|speculative|open|general) applications?|talent (?:pool|community)|bolsa de (?:talento|empleo|trabajo|candidatos)";
const EVERGREEN = words(FOR_LATER);
const EVERGREEN_TITLE = words(`${FOR_LATER}|future (?:jobs|openings?|opportunities|vacancies|roles)|futuras (?:vacantes|oportunidades|ofertas)`);
/** "If nothing here fits, send us an open application" goes at the end of real postings, and a recruiter's job is to keep a talent pool. */
const OTHERWISE = words("if|si no|en caso de|no encaja\\w*|don't see|don’t see|can't find|can’t find|other|otras?|(?:build|maintain|manage|develop|grow|expand)(?:ing)?|crear|mantener|gestionar|ampliar");

type Period = "hour" | "day" | "month" | "year";
/** What a figure comes to a year: 1,760 hours or 220 days of work, 12 months. */
const YEARLY: Record<Period, number> = { hour: 1_760, day: 220, month: 12, year: 1 };
const PERIODS: [Period, RegExp][] = [
  ["hour", /(?:\/|\bper\b|\ban?\b|\bpor\b|\bla\b|€)\s*(?:h|hr|hora|hour)\b|\bhourly\b/iu],
  ["day", /(?:\/|\bper\b|\ba\b|\bpor\b|\bal\b)\s*(?:day|d[ií]a)\b|\bdaily\b|\bday rate\b/iu],
  ["month", /(?:\/|\bper\b|\ba\b|\bpor\b|\bal\b)\s*(?:month|mes)\b|\bmonthly\b|\bmensual(?:es)?\b/iu],
  ["year", /(?:\/|\bper\b|\ba\b|\bpor\b|\bal\b)\s*(?:year|annum|a[ñn]o)(?![\p{L}])|\b(?:yearly|annual(?:ly)?|anual(?:es)?|p\.a\.|sba|b\/a)(?![\p{L}])/iu],
];
/** A figure in each period is in here, or it's misread. */
const LIKELY: Record<Period, [number, number]> = { hour: [4, 300], day: [30, 2_500], month: [400, 25_000], year: [8_000, 500_000] };

const CURRENCIES: [string, RegExp][] = [
  ["EUR", /€|\beuros?\b|\beur\b/iu],
  ["GBP", /£|\bgbp\b/iu],
  ["USD", /\$|\busd\b/iu],
  ["CHF", /\bchf\b/iu],
];

/** The most it pays a year, from a salary as written; null when the currency, the period or the figures aren't clear. */
function mostAYear(text: string, currency: string): number | null {
  const named = CURRENCIES.filter(([, sign]) => sign.test(text)).map(([code]) => code);
  if (named.length !== 1 || named[0] !== currency) return null;
  // Net pay can't be held against a gross expectation, and "from 30,000" doesn't say the most.
  if (/\b(?:net|net[oa]s?)\b/iu.test(text)) return null;
  const amounts = [...text.matchAll(/(\d{1,3}(?:[.,\s]\d{3})+|\d+)(?:[.,]\d{1,2})?\s*(k\b|mil\b)?/giu)].map(([, digits, thousands]) => Number(digits.replace(/\D/g, "")) * (thousands ? 1_000 : 1));
  // "30–40k": the k goes for both, and only the most matters. Payments a year ("14 pagas") aren't pay.
  const payments = /\b(1[2-6])\s*(?:pagas|payments)\b/iu.exec(text);
  const pay = amounts.filter((amount) => !payments || amount !== Number(payments[1]));
  if (pay.length === 0 || (pay.length === 1 && /\b(?:from|desde|a partir de|starting at|m[íi]nimo)\b|\d\s*k?\s*[€£$]?\s*\+/iu.test(text))) return null;
  const top = Math.max(...pay);
  const said = PERIODS.filter(([, pattern]) => pattern.test(text)).map(([period]) => period);
  if (said.length > 1) return null;
  const period = said[0] ?? (top >= LIKELY.year[0] ? "year" : null);
  if (!period || top < LIKELY[period][0] || top > LIKELY[period][1]) return null;
  return top * (period === "month" && payments ? Number(payments[1]) : YEARLY[period]);
}

const SALARY_LINE = words("salario|sueldo|retribución|banda salarial|rango salarial|salary|pay range|compensation|sba");

/** The posting's pay: its salary, else the line of its text that gives one a year. */
function payOf(posting: ScoringPosting, sentences: readonly string[], currency: string): { most: number; quote: string } | null {
  for (const text of posting.salary.trim() ? [posting.salary] : sentences.filter((sentence) => SALARY_LINE.test(sentence) && sentence.length <= 300)) {
    const most = mostAYear(text, currency);
    if (most !== null) return { most, quote: text };
  }
  return null;
}

const money = (amount: number, currency: string) => new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: 0 }).format(amount);

/** What to know about a posting before applying, each at most once. `salaryMin` is the least the profile expects, gross a year. */
export function postingWarnings(posting: ScoringPosting, context: { salaryMin: number | null; currency: string; now: Date }): FitWarning[] {
  const { title, company } = posting;
  const sentences = sentencesOf(posting.description);
  const found: FitWarning[] = [];
  const warn = (code: FitWarning["code"], text: string, quote?: string) => found.push({ code, text, ...(quote ? { quote: shortened(quote) } : {}) });
  const said = (pattern: RegExp, unless?: RegExp) => sentences.find((sentence) => pattern.test(sentence) && !unless?.test(sentence));

  const client = said(CLIENT);
  if (AGENCIES.test(company.slice(0, 40))) warn("agency", "Posted by a recruitment or staffing agency, not the employer.", company);
  else if (client) warn("agency", "Looks posted for another company, which it may not name.", client);
  else if (!company.trim()) warn("agency", "The posting doesn't name the employer.");

  const contractor = CONTRACTOR_TITLE.test(title) ? title : said(CONTRACTOR, NEGATED);
  if (contractor) warn("contractor", "It looks like a contractor's job, not an employee's.", contractor);

  if (context.salaryMin && context.currency) {
    const pay = payOf(posting, sentences, context.currency);
    if (pay && pay.most < context.salaryMin) {
      warn("salary-below", `It pays up to ${money(pay.most, context.currency)} a year; you expect at least ${money(context.salaryMin, context.currency)}.`, pay.quote);
    }
  }

  if (posting.remote === true) {
    const office = said(HYBRID, REMOTE_TOO);
    if (office) warn("mode-mismatch", "Listed as remote, but its text asks for time in the office.", office);
  } else if (posting.remote === false) {
    const remote = said(REMOTE, NEGATED);
    if (remote) warn("mode-mismatch", "Not listed as remote, but its text says it is.", remote);
  }

  const posted = posting.postedAt ? Date.parse(posting.postedAt) : NaN;
  const days = Math.floor((context.now.getTime() - posted) / DAY_MS);
  if (days > OLD_DAYS) warn("old", `Posted ${days} days ago: it may be filled, or always open.`, posting.postedAt!.slice(0, 10));

  const evergreen = EVERGREEN_TITLE.test(title) ? title : said(EVERGREEN, OTHERWISE);
  if (evergreen) warn("evergreen", "It may collect applications for later rather than fill a job now.", evergreen);
  return found;
}

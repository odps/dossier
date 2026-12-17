import type { FieldKind, ScannedField } from "./types";

// (Xperia fork) What each field of an application form asks, and the answer
// to give from what Dossier knows. Pure: the /fill window runs it on the
// fields the bookmarklet found, and the tests on sample forms of Greenhouse,
// Lever, Ashby, Workable and the rest. Labels are read in English and
// Spanish. Nothing here invents an answer: a field gets a value only when
// the profile, the application or an answer the user saved has it, and the
// questions about gender, ethnicity, disability or veteran status only with
// an answer the user saved for them.

/** Answers that come from the profile, the application or the user's saved answers. */
export const ANSWER_KEYS = [
  "fullName",
  "firstName",
  "lastName",
  "firstSurname",
  "secondSurname",
  "email",
  "phone",
  "phoneCountryCode",
  "phoneNational",
  "city",
  "country",
  "location",
  "address",
  "postalCode",
  "linkedin",
  "github",
  "portfolio",
  "currentCompany",
  "currentTitle",
  "desiredRole",
  "headline",
  "summary",
  "salary",
  "noticePeriod",
  "startDate",
  "workAuthorization",
  "sponsorship",
  "relocate",
  "drivingLicence",
  "languages",
  "languageLevel",
  "yearsExperience",
  "education",
  "school",
  "howDidYouHear",
  "dob",
  "coverLetterText",
  "resumeFile",
  "coverLetterFile",
] as const;
export type AnswerKey = (typeof ANSWER_KEYS)[number];

/** The diversity questions: answered only with what the user saved for them, else left alone. */
export const EEO_KEYS = ["gender", "ethnicity", "disability", "veteran"] as const;
export type EeoKey = (typeof EEO_KEYS)[number];

/** The yes-or-no answers. */
const YES_NO_KEYS = ["workAuthorization", "sponsorship", "relocate", "drivingLicence"] as const;
type YesNoKey = (typeof YES_NO_KEYS)[number];

/** Text answers: every answer but the files, the yes-or-no ones and the language level. */
export type TextKey = Exclude<AnswerKey, "resumeFile" | "coverLetterFile" | "languageLevel">;

/** A language from the profile, with its level as stored (NATIVE, C2 … A1). */
type KnownLanguage = { name: string; level: string };

/** Everything Dossier can answer with, built on the server (answers.ts) for one profile and application. */
export type Answers = {
  text: Partial<Record<TextKey, string>>;
  yesNo: Partial<Record<YesNoKey, boolean>>;
  languages: KnownLanguage[];
  eeo: Partial<Record<EeoKey, string>>;
  /** Answers to look at again even though they're Dossier's (a name split in two, a date of birth). */
  review: AnswerKey[];
  /** Whether the application has a tailored resume and a cover letter to attach. */
  files: { resume: boolean; coverLetter: boolean };
  /** What the user might want to know for an answer Dossier can't give, e.g. the profile's work permit. */
  notes: Partial<Record<AnswerKey, string>>;
  /** Years with each skill, where the profile says them. */
  skillYears?: { name: string; years: number }[];
  /** Years of the work this profile looks for; null or missing when not known. */
  relevantYears?: number | null;
};

export type Classification =
  | { type: "answer"; key: AnswerKey; language?: string }
  | { type: "eeo"; key: EeoKey }
  /** Years with one thing ("How many years with Kubernetes?"), which the total never answers. */
  | { type: "skillYears"; subject: string }
  /** Something only the user answers: other sensitive questions. */
  | { type: "sensitive" }
  /** Consent, privacy and terms boxes: always the user's to tick. */
  | { type: "consent" }
  /** A question in words, which an AI draft can answer. */
  | { type: "question" }
  | { type: "unknown" };

// ─── Reading labels ──────────────────────────────────────────────────────────

/** Lower case, without accents or punctuation: "¿Cómo nos conociste?" → "como nos conociste". */
export function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}+]+/gu, " ")
    .trim();
}

/**
 * (Xperia fork) normalize() for telling two questions or options apart: it
 * keeps the signs that change what they ask, so "C#" isn't "C" nor "< 3
 * years" "> 3 years".
 */
export const normalizeExact = (text: string): string => normalize(text.replace(/#/g, " sharp ").replace(/[<≤]/g, " under ").replace(/[>≥]/g, " over "));

/** A name or id attribute as words: "job_application[first_name]" → "job application first name". */
export function identWords(ident: string): string {
  return normalize(ident.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_\-[\].:]+/g, " "));
}

type Rule = { key: AnswerKey | null; pattern: RegExp; anyLength?: true; kinds?: readonly FieldKind[] };

const TEXT_KINDS: readonly FieldKind[] = ["text", "email", "tel", "url", "number", "date", "textarea", "combobox"];

/**
 * In order: the more specific first. Rules without `anyLength` only match
 * short labels ("First name", "Ciudad"), so a long question that happens to
 * mention a company or a website stays a question. `key: null` marks things
 * Dossier never knows (a current salary, a second address line).
 */
const RULES: readonly Rule[] = [
  { key: null, pattern: /\b(current|present|actual|last) (base )?(salary|compensation|pay|salario|sueldo|retribucion)\b|\b(salario|sueldo|retribucion) actual\b/, anyLength: true },
  { key: null, pattern: /\b(address line 2|line 2|direccion 2|middle name|segundo nombre|referred by|referral name|who referred|referido por|recommended by|password|contrasena)\b/, anyLength: true },
  { key: "sponsorship", pattern: /\b(sponsor\w*|patrocini\w*|visa)\b/, anyLength: true },
  {
    key: "workAuthorization",
    pattern:
      /\b(authori[sz]\w* to work|work authori[sz]ation|right to work|eligible to work|legally (able|allowed|entitled|permitted|eligible|authori[sz]ed)|permiso de trabajo|autorizacion (para|de) trabajo|autorizad\w* (para|a) trabajar|derecho a trabajar|work permit|residence permit|permiso de residencia)\b/,
    anyLength: true,
  },
  { key: "relocate", pattern: /\b(relocat\w*|reubica\w*|traslad\w*|mudarte|mudarse|cambiar de (residencia|ciudad)|cambio de residencia)\b/, anyLength: true },
  { key: "drivingLicence", pattern: /\b(driv\w*(?: s)? licen[cs]e|driving permit|carne de conducir|carnet de conducir|permiso de conducir|licencia de conducir|carne b|carnet b)\b/, anyLength: true },
  {
    key: "howDidYouHear",
    pattern:
      /\b(how did you (hear|find|learn|come across)|where did you (hear|find|see|learn)|how (did|have) you (heard|found)|como (nos )?(conociste|has conocido|conoces|te enteraste|supiste|llegaste|encontraste|has encontrado)|donde (viste|encontraste|conociste)|referral source|source of (application|referral)|por que medio)\b|^(source|fuente)$/,
    anyLength: true,
  },
  {
    key: "salary",
    pattern:
      /\b(salary|salario|compensation|remuneraci\w*|retribuci\w*|sueldo|pay expectations?|desired pay|expected pay|banda salarial|pretensi\w* (salarial\w*|economic\w*)|expectativas? (salarial\w*|economic\w*)|rate expectations?|desired (rate|salary))\b/,
    anyLength: true,
  },
  { key: "noticePeriod", pattern: /\b(notice period|notice|preaviso|periodo de (preaviso|aviso))\b/, anyLength: true },
  {
    key: "startDate",
    pattern:
      /\b(start date|earliest (start|date)|available (from|to start|start)|availability|when (can|could) you (start|join)|fecha (de )?(incorporacion|inicio|disponibilidad)|disponibilidad|incorporacion|cuando (podrias|puedes|podria) (empezar|incorporarte|comenzar)|date available)\b/,
    anyLength: true,
  },
  { key: "yearsExperience", pattern: /\b(years? of (professional |relevant |work |total )?experience|anos de experiencia|experiencia en anos|how many years)\b/, anyLength: true },
  { key: "coverLetterText", pattern: /\b(cover letter|carta de (presentacion|motivacion)|motivation(al)? letter|letter of motivation|anschreiben|lettre de motivation)\b/, anyLength: true },
  { key: "linkedin", pattern: /\blinked ?in\b/, anyLength: true },
  { key: "github", pattern: /\bgit ?hub\b/, anyLength: true },
  { key: "portfolio", pattern: /\b(your|tu|su) (personal )?(website|portfolio|portafolio|portfolio url|web|pagina web|blog)\b/, anyLength: true },
  { key: "portfolio", pattern: /\b(portfolio|portafolio|website|web site|personal (site|web|page|url)|pagina (web|personal)|sitio web|web personal|blog|homepage|other (url|link|website)|url|urls other)\b/ },
  { key: "email", pattern: /\b(e ?mail|correo( electronico)?)\b/, anyLength: true, kinds: ["text", "email"] },
  { key: "phoneCountryCode", pattern: /\b(country (phone |dial(ing)? |calling )?code|phone code|dial(ing)? code|calling code|prefijo|codigo (de )?(pais|telefonico|area))\b/ },
  { key: "phone", pattern: /\b(phone|telephone|mobile|cell|telefono|movil|celular|tel)\b/, anyLength: true, kinds: ["text", "tel", "number"] },
  { key: "dob", pattern: /\b(date of birth|birth ?date|birthday|fecha de nacimiento|nacimiento|dob)\b/ },
  { key: "postalCode", pattern: /\b(zip|postal|postcode|codigo postal|cp)\b/ },
  { key: "desiredRole", pattern: /\b(position applied|applying for|desired (position|role|job)|puesto (al que|deseado|solicitado)|target role)\b/ },
  { key: "fullName", pattern: /^(full |legal |your |complete |applicant |candidate )?name$|^nombre (y apellidos?|completo)$|^name and surname$|^tu nombre$/ },
  { key: "firstName", pattern: /\b(first|given|fore) ?name\b|^nombres?$|^nombre de pila$|^preferred (first )?name$|^name first$|\bfname\b/ },
  { key: "firstSurname", pattern: /^primer apellido$/ },
  { key: "secondSurname", pattern: /^segundo apellido$/ },
  { key: "lastName", pattern: /\b(last|family|sur) ?name\b|\bsurname\b|^apellidos?$|\blname\b/ },
  { key: "country", pattern: /\b(country|pais|nation of residence)\b/ },
  { key: "city", pattern: /\b(city|ciudad|town|localidad|poblacion|municipio)\b/ },
  { key: "location", pattern: /\b(location|ubicacion|located|based|where do you live|lugar de residencia|residencia|current location|localizacion)\b/ },
  { key: "address", pattern: /\b(street|address|direccion|domicilio)\b/ },
  { key: "currentCompany", pattern: /\b(current (company|employer|organi[sz]ation)|present employer|empresa actual|employer|company name|organi[sz]ation)\b|^(org|company|empresa)$/ },
  { key: "currentTitle", pattern: /\b(current (job )?(title|role|position)|job title|cargo actual|puesto actual|posicion actual|occupation|ocupacion)\b|^(title|cargo)$/ },
  { key: "headline", pattern: /\b(headline|titular|professional title)\b/ },
  {
    key: "summary",
    pattern: /\b(summary|resumen profesional|about (you|yourself|me)|sobre ti|acerca de ti|perfil profesional|tell us about yourself|presentate|introduce yourself)\b/,
    anyLength: true,
    kinds: ["textarea", "text"],
  },
  { key: "school", pattern: /\b(school|university|universidad|college|institution|institucion|centro (de estudios|educativo))\b/ },
  { key: "education", pattern: /\b(degree|titulacion|titulo|estudios|education|educacion|formacion( academica)?|level of education|nivel de estudios|qualification)\b/ },
  { key: "languages", pattern: /^(languages?|idiomas?)$|\b(languages you speak|idiomas que hablas|que idiomas|which languages)\b/, anyLength: true },
];

/** Consent, privacy and terms: the user's to tick, always. */
const CONSENT =
  /\b(consent|agree|accept|privacy|terms|gdpr|rgpd|lopd|acepto|aceptar|politica de privacidad|consiento|consentimiento|he leido|i have read|autorizo|tratamiento de (mis )?datos|data (processing|protection|retention)|proteccion de datos|talent (pool|community|network)|future (opportunities|positions|roles|vacancies)|newsletter|marketing|comunicaciones|i confirm|i certify|declaro|confirmo)\b/;

const EEO: readonly { key: EeoKey; pattern: RegExp }[] = [
  { key: "gender", pattern: /\b(gender|sex|genero|sexo)\b/ },
  { key: "ethnicity", pattern: /\b(race|racial|ethnic\w*|etnia|etnico|raza|hispanic|latin[oa]x?|origen etnico)\b/ },
  { key: "disability", pattern: /\b(disab\w*|discapacidad|minusvalia|diversidad funcional|handicap)\b/ },
  { key: "veteran", pattern: /\b(veteran|military (service|status)|armed forces|servicio militar)\b/ },
];

/** Never answered by Dossier, whatever the user saved. */
const SENSITIVE =
  /\b(sexual orientation|orientacion sexual|lgbt\w*|transgender|pronouns?|pronombres?|religio\w*|marital|estado civil|pregnan\w*|embaraz\w*|union member\w*|sindicat\w*|criminal|convict\w*|antecedentes penales|health condition|condicion de salud|medical condition)\b/;

/** autocomplete values (WHATWG) that say exactly what a field is. */
const AUTOCOMPLETE: Record<string, AnswerKey> = {
  name: "fullName",
  "given-name": "firstName",
  "family-name": "lastName",
  email: "email",
  tel: "phone",
  "tel-national": "phoneNational",
  "tel-country-code": "phoneCountryCode",
  "address-level2": "city",
  country: "country",
  "country-name": "country",
  "postal-code": "postalCode",
  "street-address": "address",
  "address-line1": "address",
  organization: "currentCompany",
  "organization-title": "currentTitle",
  url: "portfolio",
  bday: "dob",
};

/** Languages as their names are written in English and Spanish, to find one in a label. */
const LANGUAGE_NAMES: Record<string, string[]> = {
  english: ["english", "ingles"],
  spanish: ["spanish", "espanol", "castellano"],
  french: ["french", "frances"],
  german: ["german", "aleman"],
  italian: ["italian", "italiano"],
  portuguese: ["portuguese", "portugues"],
  catalan: ["catalan", "catala"],
  basque: ["basque", "euskera", "vasco"],
  galician: ["galician", "gallego"],
  dutch: ["dutch", "neerlandes", "holandes"],
  chinese: ["chinese", "chino", "mandarin"],
  japanese: ["japanese", "japones"],
  arabic: ["arabic", "arabe"],
  russian: ["russian", "ruso"],
  polish: ["polish", "polaco"],
  swedish: ["swedish", "sueco"],
  danish: ["danish", "danes"],
  norwegian: ["norwegian", "noruego"],
  finnish: ["finnish", "finlandes"],
  turkish: ["turkish", "turco"],
  romanian: ["romanian", "rumano"],
  greek: ["greek", "griego"],
  hindi: ["hindi"],
  korean: ["korean", "coreano"],
};

/** Which language, by its English name, `text` mentions, if any. */
export function languageIn(text: string): string | undefined {
  const words = ` ${normalize(text)} `;
  return Object.keys(LANGUAGE_NAMES).find((language) => LANGUAGE_NAMES[language].some((name) => words.includes(` ${name} `)));
}

const LEVEL_WORDS = /\b(level|nivel|proficiency|dominio|fluency|fluidez|command of|conocimientos? de)\b/;

const isShort = (label: string) => !label.includes("?") && normalize(label).split(" ").length <= 6;

function matchRules(text: string, kind: FieldKind, short: boolean): AnswerKey | null | undefined {
  if (!text) return undefined;
  for (const rule of RULES) {
    if (!short && !rule.anyLength) continue;
    if (rule.kinds && !rule.kinds.includes(kind)) continue;
    if (rule.pattern.test(text)) return rule.key;
  }
  return undefined;
}

/** What a field asks. */
export function classifyField(field: ScannedField): Classification {
  const label = normalize(field.label);
  const ident = identWords(`${field.name} ${field.htmlId}`);
  const placeholder = normalize(field.placeholder);
  const both = `${label} ${ident}`;

  if (field.kind === "file") {
    const words = `${both} ${placeholder}`;
    if (/\b(cover|carta|motivation|motivacion|anschreiben|lettre)\b/.test(words)) return { type: "answer", key: "coverLetterFile" };
    if (/\b(photo|foto|picture|image|imagen|avatar|portfolio|other|otros?|additional|adicional|certificate|certificado|transcript|work sample)\b/.test(words)) return { type: "unknown" };
    return { type: "answer", key: "resumeFile" };
  }

  const auto = AUTOCOMPLETE[field.autocomplete.split(/\s+/).find((token) => token in AUTOCOMPLETE) ?? ""];
  if (auto) return { type: "answer", key: auto };

  if (SENSITIVE.test(both)) return { type: "sensitive" };
  const eeo = EEO.find((entry) => entry.pattern.test(label) || entry.pattern.test(ident));
  if (eeo) return { type: "eeo", key: eeo.key };
  if (field.kind !== "textarea" && !TEXT_KINDS.includes(field.kind) && CONSENT.test(label)) return { type: "consent" };
  if (field.kind === "checkbox" && CONSENT.test(ident)) return { type: "consent" };

  // "English level", "Nivel de inglés", or a select labelled only "English".
  const language = languageIn(field.label);
  if (language && (LEVEL_WORDS.test(label) || LANGUAGE_NAMES[language].includes(label))) {
    return { type: "answer", key: "languageLevel", language };
  }

  const short = isShort(field.label);
  for (const text of [label, ident, placeholder]) {
    const key = matchRules(text, field.kind, text === label ? short : true);
    if (key === null) return { type: "unknown" };
    if (key) return { type: "answer", key };
  }
  if (field.kind === "email") return { type: "answer", key: "email" };
  if (field.kind === "tel") return { type: "answer", key: "phone" };
  if (field.kind === "textarea" || ((field.kind === "text" || field.kind === "combobox") && !short)) return { type: "question" };
  return { type: "unknown" };
}

// ─── Choosing options ────────────────────────────────────────────────────────

const YES = ["yes", "si", "yes i am", "yes i do", "true", "y"];
const NO = ["no", "no i am not", "no i do not", "false", "n"];

/** The words for each level, best first, as option lists write them in English and Spanish. */
const LEVEL_SYNONYMS: Record<string, string[]> = {
  NATIVE: ["native", "nativo", "nativa", "lengua materna", "mother tongue", "bilingual", "bilingue", "c2", "fluent", "fluido", "proficient", "excellent", "excelente"],
  C2: ["c2", "proficient", "proficiency", "fluent", "fluido", "bilingual", "bilingue", "excellent", "excelente"],
  C1: ["c1", "advanced", "avanzado", "alto", "high", "fluent", "fluido"],
  B2: ["b2", "upper intermediate", "intermedio alto", "good", "bueno", "intermediate", "intermedio"],
  B1: ["b1", "intermediate", "intermedio", "medio", "medium"],
  A2: ["a2", "elementary", "basic", "basico", "pre intermediate", "elemental"],
  A1: ["a1", "beginner", "principiante", "basic", "basico", "elemental"],
};

/**
 * The option that says `candidates` (best first): the same words, else one
 * that starts with them, else the shortest that holds them as whole words.
 * Null when none does: Dossier then leaves the choice to the user.
 */
export function matchOption(options: readonly string[], candidates: readonly string[]): string | null {
  const normalized = options.map(normalize);
  const wanted = candidates.map(normalize).filter(Boolean);
  for (const candidate of wanted) {
    const index = normalized.indexOf(candidate);
    if (index >= 0) return options[index];
  }
  for (const candidate of wanted) {
    const index = normalized.findIndex((option) => option.startsWith(`${candidate} `));
    if (index >= 0) return options[index];
  }
  for (const candidate of wanted) {
    if (candidate.length < 3) continue;
    const holding = normalized
      .map((option, index) => ({ option, index }))
      .filter(({ option }) => ` ${option} `.includes(` ${candidate} `))
      .sort((a, b) => a.option.length - b.option.length);
    if (holding.length > 0) return options[holding[0].index];
  }
  return null;
}

/** The option for yes or no; null when the options aren't a plain yes and no. */
export function yesNoOption(options: readonly string[], yes: boolean): string | null {
  return matchOption(options, yes ? YES : NO);
}

/** The options for a language's level, from the stored level (NATIVE, C1…). */
export function levelOption(options: readonly string[], level: string): string | null {
  return matchOption(options, LEVEL_SYNONYMS[level] ?? []);
}

const COUNTRY_LOCALES = ["en", "es", "de", "fr", "pt", "it", "nl", "ca"];
let regionNames: Map<string, string[]> | null = null;

/** A country's names in the languages forms here use, so "Spain" picks "España"; just the name when it isn't one. */
export function countryNames(country: string): string[] {
  if (!regionNames) {
    regionNames = new Map();
    const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
    const displays = COUNTRY_LOCALES.flatMap((locale) => {
      try {
        return [new Intl.DisplayNames([locale], { type: "region", fallback: "none" })];
      } catch {
        return [];
      }
    });
    for (const first of letters) {
      for (const second of letters) {
        const names = displays.map((display) => display.of(first + second)).filter((name): name is string => Boolean(name));
        if (names.length === 0) continue;
        const all = [...new Set(names)];
        for (const name of all) regionNames.set(normalize(name), all);
      }
    }
    for (const [alias, name] of [["usa", "united states"], ["us", "united states"], ["uk", "united kingdom"], ["england", "united kingdom"], ["holland", "netherlands"]]) {
      const names = regionNames.get(name);
      if (names) regionNames.set(alias, names);
    }
  }
  return regionNames.get(normalize(country)) ?? [country];
}

// ─── The plan ────────────────────────────────────────────────────────────────

/** fill: Dossier's answer. review: an answer to look at. empty: Dossier has none, the user fills it. skip: left alone. */
type FieldStatus = "fill" | "review" | "empty" | "skip";

export type PlannedField = {
  id: string;
  classification: Classification;
  status: FieldStatus;
  /** For the window: why it's to review, empty or left alone. */
  why: string;
  /** Text, an option's text, or "true"/"false" for a checkbox; "" for none. */
  value: string;
  /** Options to tick in a checkbox group or multiple select. */
  values?: string[];
  /** Where the value is from. */
  source: "profile" | "saved" | null;
  /** A question in words that an AI draft can answer. */
  draftable: boolean;
};

/** What each answer is, in the window's words. */
export const ANSWER_LABELS: Record<AnswerKey | EeoKey, string> = {
  fullName: "Full name",
  firstName: "First name",
  lastName: "Last name",
  firstSurname: "First surname",
  secondSurname: "Second surname",
  email: "Email",
  phone: "Phone",
  phoneCountryCode: "Phone country code",
  phoneNational: "Phone number",
  city: "City",
  country: "Country",
  location: "Location",
  address: "Address",
  postalCode: "Postal code",
  linkedin: "LinkedIn",
  github: "GitHub",
  portfolio: "Website or portfolio",
  currentCompany: "Current company",
  currentTitle: "Current title",
  desiredRole: "Role applied for",
  headline: "Headline",
  summary: "Summary",
  salary: "Salary expectation",
  noticePeriod: "Notice period",
  startDate: "Start date",
  workAuthorization: "Work authorization",
  sponsorship: "Visa sponsorship",
  relocate: "Relocation",
  drivingLicence: "Driving licence",
  languages: "Languages",
  languageLevel: "Language level",
  yearsExperience: "Years of experience",
  education: "Education",
  school: "School",
  howDidYouHear: "How you heard",
  dob: "Date of birth",
  coverLetterText: "Cover letter",
  resumeFile: "Resume (PDF)",
  coverLetterFile: "Cover letter (PDF)",
  gender: "Gender",
  ethnicity: "Ethnicity",
  disability: "Disability",
  veteran: "Veteran status",
};

/** What a field is, for the window: "First name", "Question", "Left alone". */
export function describe(classification: Classification): string {
  switch (classification.type) {
    case "answer":
      return classification.key === "languageLevel" && classification.language
        ? `${classification.language[0].toUpperCase()}${classification.language.slice(1)} level`
        : ANSWER_LABELS[classification.key];
    case "eeo":
      return ANSWER_LABELS[classification.key];
    case "skillYears":
      return `Years with ${classification.subject}`;
    case "sensitive":
      return "Sensitive question";
    case "consent":
      return "Consent";
    case "question":
      return "Question";
    case "unknown":
      return "Unknown";
  }
}

const yesNoText = (yes: boolean, lang: string) => (/^es\b/i.test(lang) ? (yes ? "Sí" : "No") : yes ? "Yes" : "No");

/** A YYYY-MM-DD date as a text field in the page's language most likely wants it. */
function dateText(iso: string, lang: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return iso;
  const [, year, month, day] = match;
  if (/^de\b/i.test(lang)) return `${day}.${month}.${year}`;
  if (/^(es|fr|it|pt|ca|nl)\b/i.test(lang) || /^en-(gb|ie|au|nz|in)\b/i.test(lang)) return `${day}/${month}/${year}`;
  return iso;
}

/** The digits of a number in text, for number inputs: "45.000 EUR" → "45000". */
const digits = (text: string) => /\d[\d.,\s]*/.exec(text)?.[0].replace(/[.,\s]/g, "") ?? "";

const isChoice = (kind: FieldKind) => kind === "select" || kind === "radio";

type Draft = Pick<PlannedField, "status" | "why" | "value" | "values" | "source">;

const EMPTY_WHY = "Dossier doesn't know this. Fill it in on the page.";
const empty = (why = EMPTY_WHY): Draft => ({ status: "empty", why, value: "", source: null });
const skip = (why: string): Draft => ({ status: "skip", why, value: "", source: null });

/** The answer for one field of a known kind. */
function answerFor(field: ScannedField, classification: Classification, answers: Answers, lang: string, context: { splitPhone: boolean }): Draft {
  if (classification.type === "consent") return skip("Consent and privacy boxes are yours to tick.");
  if (classification.type === "sensitive") return skip("A sensitive question: Dossier leaves it to you.");
  if (classification.type === "eeo") {
    const saved = answers.eeo[classification.key];
    if (!saved) return skip("Left alone: save an answer in Form filler to have it filled.");
    if (isChoice(field.kind)) {
      const option = matchOption(field.options, [saved]);
      return option ? { status: "review", why: "From the answer you saved.", value: option, source: "saved" } : empty(`None of the options matches your saved answer “${saved}”.`);
    }
    if (TEXT_KINDS.includes(field.kind)) return { status: "review", why: "From the answer you saved.", value: saved, source: "saved" };
    return skip("Left alone.");
  }
  if (classification.type !== "answer") return empty();

  const key = classification.key;
  const note = answers.notes[key];
  const why = (base: string) => (note ? `${base} ${note}` : base);
  const reviewed = answers.review.includes(key);
  const found = (value: string, source: "profile" | "saved" = "profile"): Draft =>
    reviewed ? { status: "review", why: why("Check it."), value, source } : { status: "fill", why: "", value, source };

  if (key === "resumeFile" || key === "coverLetterFile") {
    const has = key === "resumeFile" ? answers.files.resume : answers.files.coverLetter;
    return has ? { status: "fill", why: "", value: key === "resumeFile" ? "resume" : "letter", source: "profile" } : empty(key === "resumeFile" ? "No tailored resume to attach: choose the application, or attach a file yourself." : "No cover letter to attach.");
  }

  if (key === "languageLevel") {
    const language = classification.language && answers.languages.find((known) => languageIn(known.name) === classification.language);
    if (!language) return empty("That language isn't in your profile.");
    if (isChoice(field.kind)) {
      const option = levelOption(field.options, language.level);
      return option ? { status: "review", why: "Check the level.", value: option, source: "profile" } : empty("None of the options matches your level.");
    }
    return TEXT_KINDS.includes(field.kind) ? { status: "review", why: "Check the level.", value: answers.text.languages?.split(", ").find((entry) => languageIn(entry) === classification.language) ?? "", source: "profile" } : empty();
  }

  if ((YES_NO_KEYS as readonly string[]).includes(key)) {
    const yes = answers.yesNo[key as YesNoKey];
    if (yes === undefined) return empty(why(key === "sponsorship" || key === "workAuthorization" ? "Save your answer in Form filler, or choose it on the page." : EMPTY_WHY));
    // Work permits depend on the job's country: the user saved one answer for all, so they check it each time.
    const perCountry = key === "sponsorship" || key === "workAuthorization";
    const source = perCountry ? "saved" : "profile";
    const chosen = (value: string): Draft => (perCountry ? { status: "review", why: why("Check it holds for this job's country."), value, source } : found(value, source));
    if (field.kind === "checkbox") return chosen(String(yes));
    if (isChoice(field.kind)) {
      const option = yesNoOption(field.options, yes);
      return option ? chosen(option) : empty(why("The options aren't a plain yes or no."));
    }
    if (TEXT_KINDS.includes(field.kind)) {
      // A licence's type ("B") says more than "Yes".
      return chosen(key === "drivingLicence" && answers.text.drivingLicence ? answers.text.drivingLicence : yesNoText(yes, lang));
    }
    return empty();
  }

  if (key === "languages" && field.kind === "checkboxes") {
    const values = answers.languages.map((language) => matchOption(field.options, [language.name, ...(LANGUAGE_NAMES[languageIn(language.name) ?? ""] ?? [])])).filter((option): option is string => Boolean(option));
    return values.length > 0 ? { status: "review", why: "Check the languages.", value: values.join(", "), values, source: "profile" } : empty();
  }

  let text = answers.text[key === "phone" && context.splitPhone ? "phoneNational" : (key as TextKey)] ?? "";
  if (key === "startDate" && !text) text = answers.text.noticePeriod ?? "";
  if (!text) return empty(why(EMPTY_WHY));

  if (isChoice(field.kind)) {
    const candidates = key === "country" ? countryNames(text) : key === "phoneCountryCode" ? [text, text.replace("+", ""), ...countryNames(answers.text.country ?? "")] : [text];
    const option = matchOption(field.options, candidates);
    return option ? found(option, key === "howDidYouHear" ? "saved" : "profile") : empty(`None of the options matches “${text}”.`);
  }
  if (field.kind === "checkbox" || field.kind === "checkboxes" || field.kind === "file") return empty();
  if (field.kind === "number") {
    const number = digits(text);
    if (!number) return empty();
    return key === "salary" ? { status: "review", why: "Check the amount and its currency.", value: number, source: "profile" } : found(number);
  }
  if (field.kind === "date") {
    return /^\d{4}-\d{2}-\d{2}$/.test(text) ? found(text) : empty(`Your profile says “${text}”, not a date.`);
  }
  if (key === "dob" || key === "startDate") {
    const value = dateText(text, lang);
    return { status: "review", why: "Check the date's format.", value, source: "profile" };
  }
  if (field.kind === "combobox") return { status: "review", why: "Pick the matching suggestion on the page.", value: text, source: "profile" };
  if (field.maxLength && text.length > field.maxLength) return { status: "review", why: `Cut to the field's ${field.maxLength} characters.`, value: text.slice(0, field.maxLength), source: "profile" };
  return found(text, key === "howDidYouHear" ? "saved" : "profile");
}

/**
 * What to do with each field: the answer, and whether it's for the user to
 * check, fill or leave. A field that already has a value on the page is left
 * alone; the user can still give it one in the window.
 */
export function planFill(fields: readonly ScannedField[], answers: Answers, lang = ""): PlannedField[] {
  const classified = fields.map((field) => ({ field, classification: classifyField(field) }));
  const keys = new Set(classified.flatMap(({ classification }) => (classification.type === "answer" ? [classification.key] : [])));
  // "Name" beside "Surname" is the first name, as Spanish forms have it.
  const nameIsFirst = keys.has("lastName") || keys.has("firstSurname");
  const context = { splitPhone: keys.has("phoneCountryCode") };

  return classified.map(({ field, classification: found }) => {
    const classification: Classification = found.type === "answer" && found.key === "fullName" && nameIsFirst ? { type: "answer", key: "firstName" } : found;
    const draftable = classification.type === "question" || (classification.type === "answer" && (classification.key === "summary" || classification.key === "coverLetterText") && (field.kind === "textarea" || field.kind === "text"));
    if (field.hasValue && field.kind !== "file") {
      return { id: field.id, classification, status: "skip", why: "Already filled on the page.", value: "", source: null, draftable: false };
    }
    if (classification.type === "question") {
      return { id: field.id, classification, status: "empty", why: "A question for you, or for an AI draft you check.", value: "", source: null, draftable };
    }
    const draft = answerFor(field, classification, answers, lang, context);
    return { id: field.id, classification, ...draft, draftable };
  });
}

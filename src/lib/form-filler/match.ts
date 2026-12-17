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
  /**
   * `negated`: the question is the answer's opposite ("… without a visa?").
   * `open`: it's about this, but a saved yes or no doesn't answer it ("What
   * type of visa do you have?"), so it's the user's, never an AI draft's.
   */
  | { type: "answer"; key: AnswerKey; language?: string; negated?: true; open?: true }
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
export const normalizeExact = (text: string): string => normalize(text.replace(/#/g, " sharp ").replace(/[<\u2264]/g, " under ").replace(/[>\u2265]/g, " over "));

/** A name or id attribute as words: "job_application[first_name]" → "job application first name". */
export function identWords(ident: string): string {
  return normalize(ident.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_\-[\].:]+/g, " "));
}

type Rule = { key: AnswerKey | null; pattern: RegExp; anyLength?: true; kinds?: readonly FieldKind[] };

const TEXT_KINDS: readonly FieldKind[] = ["text", "email", "tel", "url", "number", "date", "textarea", "combobox"];
/** Controls where the user picks from a few answers. */
const CHOICE_KINDS: readonly FieldKind[] = ["select", "radio", "buttons", "checkbox", "checkboxes", "combobox"];

/**
 * In order: the more specific first. Rules without `anyLength` only match
 * short labels ("First name", "Ciudad"), so a long question that happens to
 * mention a company or a website stays a question. `key: null` marks things
 * Dossier never knows (a current salary, a second address line, anyone
 * else's name or phone). Work permits and years are read before these
 * (permitQuestion, answerAsked), since their wording turns them around.
 */
const RULES: readonly Rule[] = [
  { key: null, pattern: /\b(current|present|actual|last) (base )?(salary|compensation|pay|salario|sueldo|retribucion)\b|\b(salario|sueldo|retribucion) actual\b/, anyLength: true },
  { key: null, pattern: /\b(address line 2|line 2|direccion 2|middle name|segundo nombre|referred by|referral name|who referred|referido por|recommended by|password|contrasena)\b/, anyLength: true },
  { key: "relocate", pattern: /\b(relocat\w*|reubica\w*|traslad\w*|mudarte|mudarse|cambiar de (residencia|ciudad)|cambio de residencia)\b/, anyLength: true },
  { key: "drivingLicence", pattern: /\b(driv\w*(?: s)? licen[cs]e|driving permit|carne de conducir|carnet de conducir|permiso de conducir|licencia de conducir|carne b|carnet b)\b/, anyLength: true },
  {
    key: "howDidYouHear",
    pattern:
      /\b(how (did|have) you (first |originally )?(hear|heard)|(how|where) (did|have) you (first )?(find|found|learn|learned|see|seen|come across) (out |about |of )*(us|this|our|the (job|role|position|vacancy|opening|opportunity|company|offer|ad))|where did you hear|como nos (conociste|has conocido|conoces|encontraste|has encontrado)|como (te enteraste|te has enterado|supiste|has sabido)|como (conociste|has conocido|llegaste|has llegado|encontraste|has encontrado) (a |hasta )?(la |el |esta |este |nuestr[oa] )?(nosotros|oferta|vacante|empresa|puesto|posicion|proceso|web)|donde (viste|has visto|encontraste|has encontrado|conociste) (la |el |esta |este |nuestr[oa] )?(oferta|vacante|empresa|puesto|posicion|anuncio)|referral source|source of (application|referral)|por que medio)\b|^(source|fuente)$/,
    anyLength: true,
  },
  // Someone else's, or not the current one: never the user's own.
  { key: null, pattern: /\b(emergency|emergencia|referees?|references?|referencias?|manager|supervisor|recruiter|responsable)\b.*\b(name|e ?mail|phone|contact|number|company|nombre|correo|telefono|contacto|empresa)\b|\b(name|e ?mail|phone|contact|nombre|correo|telefono|contacto)( \w+){0,2} (of|for|de|del) .*\b(manager|supervisor|referees?|references?|referencias?|responsable|emergency|emergencia)\b/, anyLength: true },
  { key: null, pattern: /\b(previous|former|past|last|anterior|ultim[oa]) (job )?(company|employer|role|title|position|empresa|puesto|cargo)\b|\b(empresa|puesto|cargo) anterior\b/ },
  { key: null, pattern: /\b(preferred|desired|preferid[oa]|desead[oa]|work|job|office|birth|issuing) (location|city|country|place)\b|\b(ubicacion|ciudad|pais|lugar) (preferid[oa]|desead[oa]|de (nacimiento|trabajo|origen|expedicion))\b|\b(city|country|place) of (birth|origin|issue)\b/ },
  {
    key: "salary",
    pattern:
      /\b(salary|salario|compensation|remuneraci\w*|retribuci\w*|sueldo|pay expectations?|desired pay|expected pay|banda salarial|pretensi\w* (salarial\w*|economic\w*)|expectativas? (salarial\w*|economic\w*)|rate expectations?|desired (rate|salary))\b/,
    anyLength: true,
  },
  { key: "noticePeriod", pattern: /\b(notice period|how much notice|notice (do|would|must) you|preaviso|periodo de (preaviso|aviso))\b|^notice$/, anyLength: true },
  {
    key: "startDate",
    pattern:
      /\b(start date|earliest (start|date)|available (from|to start|start)|availability|when (can|could) you (start|join)|fecha (de )?(incorporacion|inicio|disponibilidad)|disponibilidad|incorporacion|cuando (podrias|puedes|podria) (empezar|incorporarte|comenzar)|date available)\b/,
    anyLength: true,
  },
  // Only in a field's name or id: a label is read by answerAsked.
  { key: "yearsExperience", pattern: /\b(years? (of )?(professional |relevant |work |total )?experience|anos (de )?experiencia|experience years|experiencia anos)\b/, anyLength: true },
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

/** An option of a list or a box that gives consent. */
const CONSENT_OPTION = /\b(i (agree|accept|consent|have read)|acepto|consiento|autorizo|he leido|doy mi consentimiento)\b/;
/** A question about the user's work that only mentions one of CONSENT's words ("Years of marketing experience"). */
const ABOUT_WORK = /\b(experience|experiencia|how many|cuantos)\b/;
const EXPLICIT_CONSENT = /\b(agree|accept\w*|consent\w*|acept\w*|autorizo|consiento|privacy|privacidad|terms|gdpr|rgpd|confirm\w*|certify|declaro)\b/;
/** A box to sign in, or to agree in writing. */
const SIGNS = /^(signature|firma)\b|\bi (hereby )?(agree|accept|certify|consent)\b/;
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
  /\b(sexual orientation|orientacion sexual|lgbt\w*|transgender|pronouns?|pronombres?|religio\w*|marital|estado civil|pregnan\w*|embaraz\w*|union member\w*|sindicat\w*|criminal|convict\w*|antecedentes penales|health condition|condicion de salud|medical condition|age|edad|how old|years old|nationalit\w*|nacionalidad|citizen\w*|ciudadan[oia]\w*)\b/;
/** "Which of these communities do you belong to?", not "developer communities" nor a "comunidad autónoma". */
const IDENTIFYING = /\b(identify|belong\w*|under ?represented|minorit\w*|perteneces|te identificas)\b/;
const BELONGING = /\b(identify|belong\w*|part of|member of|following|under ?represented|minorit\w*|perteneces|te identificas|formas parte|siguientes)\b/;
const WORK_COMMUNITIES = /\b(open source|developers?|tech|software|data|online|user groups?|talent|autonomas?|desarrollador\w*|tecnolog\w*)\b/;
/** Options that give away what a list with a vague label asks ("Select all that apply"). */
const SENSITIVE_OPTION = /\b(lgbt\w*|transgender|non binary|no binari[oa]|veterans?|disab(led|ility|ilities)|discapacidad|hispanic|latin[oa]x?|pregnan\w*)\b/;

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

// Asking for a thing rather than for a yes or a no.
const OPEN_QUESTION = /^(what|which|when|how|why|where|who|cual|cuales|que|cuando|como|donde|por que|quien)\b/;

// Work permits. Every pattern reads normalize()d text.
const VISA = /\b(visas?|visados?)\b/;
const SPONSOR = /\b(sponsor\w*|patrocin\w*|esponsor\w*)\b/;
const PERMIT =
  /\b((work|residence|employment) permits?|permits? to work|permisos? (de|para) (trabajo|trabajar|residencia|residir)|(work|employment) authori[sz]ations?|authori[sz]ations? (to|for) (work|employment)|autorizacion (de|para) (trabajo|trabajar|residencia)|right to work|derecho a trabajar)\b/;
const MAY_WORK = /\b(authori[sz]\w* to work|eligible to work|(allowed|entitled|permitted) to work|legally (able|allowed|entitled|permitted|eligible|authori[sz]ed|work)|autorizad\w* (para|a) trabajar|trabajar legalmente)\b/;
const NEEDS = /\b(require|requires|requiring|need|needs|needing|necesit\w*|requier\w*|precis\w*)\b/;
/** "… without a visa", "… sin patrocinio": whoever needs neither answers yes. */
const WITHOUT = /\b(without|sin)\b(?=.*\b(visas?|visados?|sponsor\w*|patrocin\w*|esponsor\w*|permits?|permisos?|support|apoyo)\b)/;
const CANNOT = /\b(unable|cannot|can t|not able|not be able|no (puedes|podrias|podras)|incapaz|imposible)\b/;
const NOT_NEEDED = /\b(not|don t|doesn t|won t|no) (\w+ ){0,3}(require|need|necesit\w*|requier\w*|precis\w*)\b/;
/** About a permit, but for its kind, its number or an explanation. */
const WHICH_PERMIT = /\b(what|which|que|cual|cuales) (is |are |es |son |of )?(the |your |el |la |tu |su )?(type|kind|status|tipo|clase|estado|visas?|visados?|permits?|permisos?)\b/;
const PERMIT_DETAIL = /\b(type|status|tipo|estado|number|numero|expir\w*|caduc\w*|vence|issued)\b/;
const EXPLAIN = /\b(explain|describe|specify|details?|explica\w*|especifica\w*|detalla\w*)\b/;

/**
 * Which of the two saved answers a question about work permits asks for, and
 * which way round. Wordings that ask for both, or for something a yes or a
 * no doesn't say, are `open`.
 */
function permitQuestion(text: string, choice: boolean): Extract<Classification, { type: "answer" }> | null {
  const visa = VISA.test(text);
  const permit = PERMIT.test(text);
  const mayWork = MAY_WORK.test(text);
  const sponsor = SPONSOR.test(text);
  if ((!visa && !permit && !mayWork && !sponsor) || ABOUT_WORK.test(text)) return null;
  const open = { type: "answer", key: "workAuthorization", open: true } as const;
  const needs = NEEDS.test(text);
  if (OPEN_QUESTION.test(text) || WHICH_PERMIT.test(text) || (PERMIT_DETAIL.test(text) && !needs && !sponsor) || (!choice && EXPLAIN.test(text))) return open;

  const without = WITHOUT.exec(text);
  if (without) {
    const before = text.slice(0, without.index);
    const turned = NEEDS.test(before) || CANNOT.test(before) || VISA.test(before) || SPONSOR.test(before) || /\b(or|o)\b.*\b(require|need|necesit\w*|requier\w*)\b/.test(text.slice(without.index));
    return turned ? open : { type: "answer", key: "sponsorship", negated: true };
  }
  if (NOT_NEEDED.test(text)) return /^(i |no (necesito|requiero|preciso))/.test(text) ? { type: "answer", key: "sponsorship", negated: true } : open;

  if (sponsor || ((visa || permit) && (needs || /\brequired\b/.test(text)))) {
    // "Are you authorized to work here, or do you need sponsorship?": yes means nothing.
    const both = (mayWork && /\b(are you|estas|eres)\b/.test(text)) || (permit && /\b(you( \w+)? (have|hold|possess)|tienes|dispones|posees|cuentas con)\b/.test(text));
    return both ? open : { type: "answer", key: "sponsorship" };
  }
  // "Do you have a visa?" says little of someone who needs none.
  if ((!permit && !mayWork) || CANNOT.test(text) || /\bnot\b/.test(text)) return open;
  return { type: "answer", key: "workAuthorization" };
}

// Years of experience.
const ASKS_YEARS =
  /\b(how many years|cuantos anos|number of years|numero de anos|(years|anos)( \S+){0,6} (experience|experiencia)|(experience|experiencia)( \S+){0,8} (years|anos)|years (of )?(working|using|coding|programming|doing|in|with|as)|anos (de )?(llevas|trabajando|programando|usando|utilizando|desarrollando|en|con|como))\b/;
const OF_WORK = /\b(experience|experiencia|work\w*|trabaj\w*|professional\w*|profesional\w*|laboral|career|carrera|using|usando|llevas)\b/;
/** "Do you have at least 3 years …?": a yes or a no, not a number. */
const YEARS_THRESHOLD = /^(do|does|have|has|did|are|is|can|could|tienes|cuentas|dispones|posees|eres)\b|\b(at least|minimum|al menos|minimo)\b|\d\+? (or more |o mas )?(years|anos)\b/;
const RELEVANT = /\b(relevant|related|similar(es)?|relevantes?|relacionad[oa]s?|comparable|this (role|field|position|area)|(este|esta) (puesto|campo|area|rol|posicion))\b/;

/** The words of a question about years that don't say what they're years of. */
const YEARS_WORDS =
  /^(how|many|years?|number|of|experiences?|do|does|you|have|had|ve|been|i|with|in|on|at|for|to|as|an?|the|your|using|used|working|worked|work|professional(ly)?|total|overall|full|time|paid|hands|commercial|practical|relevant|related|similar|comparable|this|that|roles?|positions?|jobs?|field|area|please|indicate|enter|specify|tell|us|currently|what|is|s|are|and|or|cuant[oa]s|anos?|numero|del?|experiencias?|tienes?|tengo|tus?|su|en|con|como|para|el|las?|los|una?|que|llevas?|trabajando|trabajado|trabajo|has|usando|utilizando|laboral|profesional|relevantes?|relacionad[oa]|similares|est[ea]|puestos?|rol|posicion|campo|indica(nos)?|indique|por|favor|[yoe])$/;

/** What's left of a question about years once its stock words are gone: "Kubernetes"; "" when nothing is. */
function yearsSubject(label: string): string {
  const words = label.split(/\s+/).filter(Boolean);
  const says = words.map((word) => {
    const read = normalize(word);
    return read !== "" && !read.split(" ").every((part) => YEARS_WORDS.test(part));
  });
  const first = says.indexOf(true);
  if (first < 0) return "";
  return words
    .slice(first, says.lastIndexOf(true) + 1)
    .join(" ")
    .replace(/^[^\p{L}\p{N}.]+/u, "")
    .replace(/[^\p{L}\p{N}+#]+$/u, "")
    .slice(0, 120);
}

// Questions that only mention a rule's words.
/** Moving isn't all they ask, or it isn't whether the user would. */
const NOT_JUST_RELOCATE =
  /\b(or|o|based|located|live|living|reside\w*|vives|address|direccion|support|assistance|package|help|ayuda|budget|reimburse\w*|paquete|need|needs|necesit\w*|have to|tendrias|not|unable|already|travel|viajar|commut\w*)\b/;
/** "relocate to Berlin": whether the user would move there isn't what the profile says. */
const RELOCATE_WHERE = /\b(relocat\w*|reubica\w*|traslad\w*|mudar\w*|residencia|ciudad) (\w+ ){0,2}(to|a|al|in|en|within)\b/;
/** Availability for something other than starting. */
const NOT_A_START =
  /\b(viaj\w*|travel\w*|guardias?|on call|turnos?|shifts?|fines? de semana|weekends?|festivos?|holidays?|noches?|nights?|nocturn\w*|horari\w*|hours?|overtime|schedule|jornada|presencial\w*|on ?site|offices?|oficinas?|hibrid\w*|hybrid|remot\w*|full time|part time|tiempo completo|interviews?|entrevistas?|llamadas?|calls?|movilidad|desplaz\w*|time ?zones?|relocat\w*|traslad\w*)\b/;
/** Contact details and links, which a question about something else often names. */
const OWN_DETAILS: ReadonlySet<AnswerKey> = new Set(["email", "phone", "linkedin", "github", "portfolio", "headline"]);
const ABOUT_ELSE = /\b(describe|explain|tell|why|how|many|which|favou?rite|proud|use[ds]?|using|buil[dt]|develop\w*|desarroll\w*|contribut\w*|cuentanos|explica\w*|por que|como|cuantos|think|opinion|opinas|like|gusta)\b/;
const A_PHONE = /\b(phone|telephone|telefono|(mobile|cell) number|(numero de|tu|su) (movil|celular))\b/;
const MOBILE_WORK = /\b(mobile|movil) (dev\w*|apps?|platforms?|testing|frameworks?|stack|first)\b|\b(app|apps|desarrollo|aplicacion(es)?) movil(es)?\b/;
const WANTS_WHY = /\b(why|explain|describe|motivat\w*|motiva\w*)\b|\bpor que (?!medio)/;
const INSTEAD = /\b(instead|lieu|en lugar|en vez|rather than)\b/;
const SALARY_ELSE = /\b(importan\w*|comfortable|agree|acuerdo|within|encaja\w*|range for this|rango para|benefits?|beneficios)\b/;
/** What a long question in a text box can still be answered with. */
const LONG_TEXT_KEYS: ReadonlySet<AnswerKey> = new Set(["coverLetterText", "salary", "noticePeriod", "startDate", "howDidYouHear", "languages"]);

/** Whether a rule's answer really answers the field, given its control and its whole label. */
function answersIt(key: AnswerKey, field: ScannedField, label: string, short: boolean): boolean {
  const textBox = field.kind === "textarea";
  if (key === "relocate") return CHOICE_KINDS.includes(field.kind) && !NOT_JUST_RELOCATE.test(label) && !OPEN_QUESTION.test(label);
  if (key === "startDate" && NOT_A_START.test(label)) return false;
  if (key === "drivingLicence") return !textBox && !/\b(vehicles?|cars?|coches?|vehiculos?|motos?)\b/.test(label);
  if (OWN_DETAILS.has(key) && (ABOUT_WORK.test(label) || MOBILE_WORK.test(label))) return false;
  if (short) return true;
  if (key === "summary" || (textBox && !LONG_TEXT_KEYS.has(key))) return false;
  if (OWN_DETAILS.has(key)) return !ABOUT_ELSE.test(label) && (key !== "phone" || A_PHONE.test(label));
  if (key === "salary") return !SALARY_ELSE.test(label) && !WANTS_WHY.test(label);
  if (key === "coverLetterText" && INSTEAD.test(label)) return false;
  return !WANTS_WHY.test(label);
}

/** A file the page reads to fill itself in: Dossier fills the fields instead. */
const AUTOFILL_FILE = /\b(auto ?fill\w*|auto ?complet\w*|autorrellen\w*|pre ?fill\w*|parse|parsing|import\w*)\b/;
const RESUME_WORDS = /\b(resume|resumes|cv|curriculum|curriculo|vitae|lebenslauf|hoja de vida)\b/;
const ANY_FILE = /\b(attachments?|adjuntos?|archivos?|files?|ficheros?|documents?|documentos?)\b/;

const fileWords = (field: ScannedField) => `${normalize(field.label)} ${identWords(`${field.name} ${field.htmlId}`)} ${normalize(field.placeholder)}`;
const isAutofillFile = (field: ScannedField) => field.kind === "file" && AUTOFILL_FILE.test(fileWords(field));

/** Whether it asks which communities or groups the user belongs to. */
function asksCommunities(label: string): boolean {
  if (WORK_COMMUNITIES.test(label)) return false;
  if (/^(communities|comunidades|colectivos)$/.test(label)) return true;
  return (/\b(communit(y|ies)|comunidad(es)?|colectivos?)\b/.test(label) && BELONGING.test(label)) || (/\b(groups?|grupos?)\b/.test(label) && IDENTIFYING.test(label));
}

/** Whether it asks for a consent or a signature, which is always the user's to give. */
function asksConsent(field: ScannedField, label: string, ident: string): boolean {
  if (field.kind === "checkbox" && CONSENT.test(ident)) return true;
  if (!CHOICE_KINDS.includes(field.kind)) return SIGNS.test(label);
  if (field.kind === "checkboxes" ? field.options.some((option) => CONSENT.test(normalize(option))) : field.options.some((option) => CONSENT_OPTION.test(normalize(option)))) return true;
  return CONSENT.test(label) && (field.kind === "checkbox" || !ABOUT_WORK.test(label) || EXPLICIT_CONSENT.test(label));
}

/** What a field asks. */
export function classifyField(field: ScannedField): Classification {
  const label = normalize(field.label);
  const ident = identWords(`${field.name} ${field.htmlId}`);
  const placeholder = normalize(field.placeholder);
  const both = `${label} ${ident}`;

  if (field.kind === "file") {
    const words = fileWords(field);
    if (isAutofillFile(field)) return { type: "unknown" };
    if (/\b(cover|carta|motivation|motivacion|anschreiben|lettre)\b/.test(words)) return { type: "answer", key: "coverLetterFile" };
    if (/\b(photo|foto|picture|image|imagen|avatar|portfolio|other|otros?|additional|adicional|certificate|certificado|transcript|work sample)\b/.test(words)) return { type: "unknown" };
    return { type: "answer", key: "resumeFile" };
  }

  const auto = AUTOCOMPLETE[field.autocomplete.split(/\s+/).find((token) => token in AUTOCOMPLETE) ?? ""];
  if (auto) return { type: "answer", key: auto };

  if (SENSITIVE.test(both) || asksCommunities(label)) return { type: "sensitive" };
  const eeo = EEO.find((entry) => entry.pattern.test(label) || entry.pattern.test(ident));
  if (eeo) return { type: "eeo", key: eeo.key };
  if (asksConsent(field, label, ident)) return { type: "consent" };

  // "English level", "Nivel de inglés", or a select labelled only "English".
  const language = languageIn(field.label);
  if (language && (LEVEL_WORDS.test(label) || LANGUAGE_NAMES[language].includes(label))) {
    return { type: "answer", key: "languageLevel", language };
  }

  const found = answerAsked(field, label, ident, placeholder);
  if (found) return found;
  if (CHOICE_KINDS.includes(field.kind) && field.options.some((option) => SENSITIVE_OPTION.test(normalize(option)))) return { type: "sensitive" };
  if (field.kind === "textarea" || ((field.kind === "text" || field.kind === "combobox") && !isShort(field.label))) return { type: "question" };
  return { type: "unknown" };
}

/** The answer, or the years, a field asks for; null when it's none of them. */
function answerAsked(field: ScannedField, label: string, ident: string, placeholder: string): Classification | null {
  const short = isShort(field.label);
  const choice = CHOICE_KINDS.includes(field.kind);

  if (ASKS_YEARS.test(label)) {
    const howMany = /\b(how many|cuantos|number of|numero de)\b/.test(label);
    if (!howMany && YEARS_THRESHOLD.test(label)) return null;
    const subject = yearsSubject(field.label);
    if (subject) return { type: "skillYears", subject };
    if (OF_WORK.test(label)) return { type: "answer", key: "yearsExperience" };
  }

  // A name or an id says what a label leaves out, but never turns a question around.
  const permit = permitQuestion(label, choice) ?? (short ? permitQuestion(ident, choice) : null);
  if (permit) return permit;

  for (const text of [label, ident, placeholder]) {
    const key = matchRules(text, field.kind, text === label ? short : true);
    if (key === null) return { type: "unknown" };
    if (!key) continue;
    if (key === "yearsExperience") {
      const subject = yearsSubject(field.label);
      return subject ? { type: "skillYears", subject } : { type: "answer", key };
    }
    return answersIt(key, field, label, short) ? { type: "answer", key } : null;
  }
  if (field.kind === "email") return { type: "answer", key: "email" };
  if (field.kind === "tel") return { type: "answer", key: "phone" };
  return null;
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
 * The option that says `candidates` (best first): the same words, else the
 * shortest that starts with them, else the shortest that holds them as whole
 * words. Null when none does: Dossier then leaves the choice to the user.
 */
export function matchOption(options: readonly string[], candidates: readonly string[]): string | null {
  const read = options.map((option, index) => ({ option: normalize(option), index }));
  const wanted = candidates.map(normalize).filter(Boolean);
  const shortest = (is: (option: string) => boolean): string | null => {
    const found = read.filter(({ option }) => is(option)).sort((a, b) => a.option.length - b.option.length);
    return found.length > 0 ? options[found[0].index] : null;
  };
  for (const candidate of wanted) {
    const option = shortest((text) => text === candidate);
    if (option !== null) return option;
  }
  for (const candidate of wanted) {
    const option = shortest((text) => text.startsWith(`${candidate} `));
    if (option !== null) return option;
  }
  for (const candidate of wanted) {
    const option = candidate.length < 3 ? null : shortest((text) => ` ${text} `.includes(` ${candidate} `));
    if (option !== null) return option;
  }
  return null;
}

/** The only item `is` holds for; null when none or several do. */
function only<T>(items: readonly T[], is: (item: T) => boolean): T | null {
  const found = items.filter(is);
  return found.length === 1 ? found[0] : null;
}

/** The option for yes or no; null when the options aren't a plain yes and no, or say it in more than one way ("Yes, with a visa", "Yes, without one"). */
export function yesNoOption(options: readonly string[], yes: boolean): string | null {
  const words = yes ? YES : NO;
  const same = words.map((word) => options.find((option) => normalize(option) === word)).find((option) => option !== undefined);
  return same ?? only(options, (option) => words.some((word) => normalize(option).startsWith(`${word} `)));
}

/** The options for a language's level, from the stored level (NATIVE, C1…). */
export function levelOption(options: readonly string[], level: string): string | null {
  return matchOption(options, LEVEL_SYNONYMS[level] ?? []);
}

/** The years an option covers, "3-5 years" or "Más de 10", both ends in it; null when it isn't about a number. */
function yearsCovered(option: string): [number, number] | null {
  const text = option.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "");
  const range = /(\d+)\s*(?:-|\u2013|\u2014|to|and|a|y|hasta)\s*(\d+)/.exec(text);
  if (range) return [Number(range[1]), Number(range[2])];
  const numbers = text.match(/\d+/g);
  if (!numbers) return /^\W*(none|no|ninguna?o?|sin experiencia|no experience)\b/.test(text) ? [0, 0] : null;
  if (numbers.length > 1) return null;
  const years = Number(numbers[0]);
  if (/\b(less than|under|fewer than|menos de)\b|</.test(text)) return [0, years - 1];
  if (/\b(up to|hasta)\b/.test(text)) return [0, years];
  if (/\b(more than|over|mas de)\b|>/.test(text)) return [years + 1, Infinity];
  if (/\+|\b(or more|and above|at least|o mas|y mas|al menos|minimo)\b/.test(text)) return [years, Infinity];
  return [years, years];
}

/** The one option a number of years falls in; null when it's none or on the edge of two. */
export function yearsOption(options: readonly string[], years: number): string | null {
  return only(options, (option) => {
    const covered = yearsCovered(option);
    return covered !== null && years >= covered[0] && years <= covered[1];
  });
}

/** A phone's country code in a list: the one of the user's own country when several share it ("+1", "+44"). */
function phoneCodeOption(options: readonly string[], code: string, country: string): string | null {
  const digits = code.replace(/\D/g, "");
  const holding = options.filter((option) => ` ${normalize(option).replace(/\+/g, " ")} `.replace(/\s+/g, " ").includes(` ${digits} `));
  if (holding.length === 1) return holding[0];
  const names = countryNames(country);
  return holding.length > 1 ? matchOption(holding, names) : matchOption(options, names);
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

/** A place's parts: "Valencia, Comunidad Valenciana, Spain". */
const placeParts = (text: string) => text.split(",").map(normalize).filter(Boolean);

/** The one suggestion for "Valencia, Spain": the same town first, and the same country in it. */
function placeOption(options: readonly string[], place: string): string | null {
  const [town, ...rest] = placeParts(place);
  if (!town || rest.length === 0) return null;
  const countries = countryNames(rest[rest.length - 1]).map(normalize);
  return only(options, (option) => {
    const parts = placeParts(option);
    return parts[0] === town && parts.slice(1).some((part) => countries.includes(part));
  });
}

/**
 * The option of a list on the page that says `value`, where nobody looks
 * before it's clicked: the same words, or the only one that can mean them
 * (`sure` false: for the user to look at). Null whenever two could.
 */
export function pickOption(options: readonly string[], value: string): { option: string; sure: boolean } | null {
  const read = normalizeExact(value);
  if (!read) return null;
  const same = options.find((option) => option === value) ?? options.find((option) => normalizeExact(option) === read);
  if (same !== undefined) return { option: same, sure: true };

  const loose = (option: string | null) => (option === null ? null : { option, sure: false });
  for (const yes of [true, false]) {
    if (!(yes ? YES : NO).includes(read)) continue;
    const option = yesNoOption(options, yes);
    return option === null ? null : { option, sure: normalize(option) === "yes" || normalize(option) === "no" || normalize(option) === "si" };
  }
  if (/^\+\d{1,4}$/.test(value.trim())) return loose(only(options, (option) => ` ${normalize(option)} `.includes(` ${value.trim()} `)));
  const level = LEVEL_SYNONYMS[read.toUpperCase()];
  if (level) return loose(matchOption(options, level));

  // A country's name in another language is the same answer.
  const names = countryNames(value).map(normalizeExact);
  if (names.length > 1) {
    const country = options.find((option) => names.includes(normalizeExact(option)));
    if (country !== undefined) return { option: country, sure: true };
    const starts = only(options, (option) => names.some((name) => normalizeExact(option).startsWith(`${name} `)));
    if (starts !== null) return loose(starts);
  }
  return loose(placeOption(options, value) ?? only(options, (option) => read.length >= 3 && ` ${normalizeExact(option)} `.includes(` ${read} `)));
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

/** Whether it's a list whose options the scan read: a dropdown of the site's own shows them only once it's opened. */
const isChoice = (field: ScannedField) => field.kind === "select" || field.kind === "radio" || field.kind === "buttons" || (field.kind === "combobox" && field.options.length > 0);

/** Words around a skill's name that don't change what it is. */
const SKILL_WORDS = /\b(programming|programacion|development|desarrollo|language|lenguaje|framework|the|el|la)\b/g;
const skillName = (text: string) => normalizeExact(text).replace(SKILL_WORDS, " ").replace(/\s+/g, " ").trim();

/** The years the profile says for exactly that skill: "Python and Django" isn't Python's. */
function yearsWith(subject: string, skills: Answers["skillYears"]): { name: string; years: number } | null {
  const wanted = skillName(subject);
  return (wanted && skills?.find((skill) => skillName(skill.name) === wanted)) || null;
}

/** A number of years in a field: always to check, since only the user knows how the employer counts them. */
function yearsDraft(field: ScannedField, years: number, why: string): Draft {
  if (isChoice(field)) {
    const option = yearsOption(field.options, years);
    return option ? { status: "review", why, value: option, source: "profile" } : empty(`None of the options is clearly yours: your profile says ${years}.`);
  }
  return TEXT_KINDS.includes(field.kind) && field.kind !== "date" ? { status: "review", why, value: String(years), source: "profile" } : empty();
}

type Draft = Pick<PlannedField, "status" | "why" | "value" | "values" | "source">;

const EMPTY_WHY = "Dossier doesn't know this. Fill it in on the page.";
const empty = (why = EMPTY_WHY): Draft => ({ status: "empty", why, value: "", source: null });
const skip = (why: string): Draft => ({ status: "skip", why, value: "", source: null });

/** The saved yes or no as the question puts it: "Can you work here without a visa?" is yes for whoever needs none and may work. */
function yesOrNo(key: YesNoKey, negated: boolean, { yesNo }: Answers): boolean | undefined {
  if (!negated) return yesNo[key];
  if (yesNo.sponsorship === true || yesNo.workAuthorization === false) return false;
  return yesNo.sponsorship === false ? true : undefined;
}

/** The answer for one field of a known kind. */
function answerFor(field: ScannedField, classification: Classification, answers: Answers, lang: string, context: { splitPhone: boolean }): Draft {
  if (classification.type === "consent") return skip("Consent and privacy boxes are yours to tick.");
  if (classification.type === "sensitive") return skip("A sensitive question: Dossier leaves it to you.");
  if (classification.type === "eeo") {
    const saved = answers.eeo[classification.key];
    if (!saved) return skip("Left alone: save an answer in Form filler to have it filled.");
    if (isChoice(field)) {
      const option = matchOption(field.options, [saved]);
      return option ? { status: "review", why: "From the answer you saved.", value: option, source: "saved" } : empty(`None of the options matches your saved answer “${saved}”.`);
    }
    if (TEXT_KINDS.includes(field.kind)) return { status: "review", why: "From the answer you saved.", value: saved, source: "saved" };
    return skip("Left alone.");
  }
  if (classification.type === "skillYears") {
    const skill = yearsWith(classification.subject, answers.skillYears);
    if (!skill) return empty(`Your profile doesn’t say how many years you have with ${classification.subject}.`);
    return yearsDraft(field, skill.years, `The years your profile says for ${skill.name}: check them.`);
  }
  if (classification.type !== "answer") return empty();
  if (classification.open) return empty(answers.notes.workAuthorization ? `About your work permit: answer it yourself. ${answers.notes.workAuthorization}` : "About your work permit: answer it yourself.");

  const key = classification.key;
  const note = answers.notes[key];
  const why = (base: string) => (note ? `${base} ${note}` : base);
  const reviewed = answers.review.includes(key);
  const found = (value: string, source: "profile" | "saved" = "profile"): Draft =>
    reviewed ? { status: "review", why: why("Check it."), value, source } : { status: "fill", why: "", value, source };
  /** A list's option: the answer itself, or the closest there is, to check. */
  const chosenOption = (option: string, candidates: readonly string[], source: "profile" | "saved" = "profile"): Draft =>
    candidates.some((candidate) => normalizeExact(candidate) === normalizeExact(option)) ? found(option, source) : { status: "review", why: why("The closest of the options: check it."), value: option, source };

  if (key === "resumeFile" || key === "coverLetterFile") {
    const has = key === "resumeFile" ? answers.files.resume : answers.files.coverLetter;
    return has ? { status: "fill", why: "", value: key === "resumeFile" ? "resume" : "letter", source: "profile" } : empty(key === "resumeFile" ? "No tailored resume to attach: choose the application, or attach a file yourself." : "No cover letter to attach.");
  }

  if (key === "languageLevel") {
    const language = classification.language && answers.languages.find((known) => languageIn(known.name) === classification.language);
    if (!language) return empty("That language isn't in your profile.");
    if (isChoice(field)) {
      const option = levelOption(field.options, language.level);
      return option ? { status: "review", why: "Check the level.", value: option, source: "profile" } : empty("None of the options matches your level.");
    }
    // The list of a dropdown is read on the page, which knows a level by its code.
    if (field.kind === "combobox") return { status: "review", why: "Check the level.", value: language.level === "NATIVE" ? "Native" : language.level, source: "profile" };
    return TEXT_KINDS.includes(field.kind) ? { status: "review", why: "Check the level.", value: answers.text.languages?.split(", ").find((entry) => languageIn(entry) === classification.language) ?? "", source: "profile" } : empty();
  }

  if ((YES_NO_KEYS as readonly string[]).includes(key)) {
    const yes = yesOrNo(key as YesNoKey, classification.negated === true, answers);
    if (yes === undefined) return empty(why(key === "sponsorship" || key === "workAuthorization" ? "Save your answer in Form filler, or choose it on the page." : EMPTY_WHY));
    // Work permits depend on the job's country: the user saved one answer for all, so they check it each time.
    const perCountry = key === "sponsorship" || key === "workAuthorization";
    const source = perCountry ? "saved" : "profile";
    const there = key === "relocate" && RELOCATE_WHERE.test(normalize(field.label));
    const chosen = (value: string): Draft => (there ? { status: "review", why: why("Check it holds for that place."), value, source } : perCountry ? { status: "review", why: why("Check it holds for this job's country."), value, source } : found(value, source));
    if (field.kind === "checkbox") return chosen(String(yes));
    if (isChoice(field)) {
      const licence = key === "drivingLicence" && yes ? answers.text.drivingLicence : undefined;
      const option = yesNoOption(field.options, yes) ?? (licence ? (field.options.find((entry) => normalize(entry) === normalize(licence)) ?? null) : null);
      return option ? chosen(option) : empty(why("The options aren't a plain yes or no."));
    }
    if (TEXT_KINDS.includes(field.kind)) {
      // A licence's type ("B") says more than "Yes", and it's all that answers "What licence do you have?".
      if (key === "drivingLicence" && !answers.text.drivingLicence && OPEN_QUESTION.test(normalize(field.label))) return empty();
      return chosen(key === "drivingLicence" && answers.text.drivingLicence ? answers.text.drivingLicence : yesNoText(yes, lang));
    }
    return empty();
  }

  if (key === "languages" && field.kind === "checkboxes") {
    const values = answers.languages.map((language) => matchOption(field.options, [language.name, ...(LANGUAGE_NAMES[languageIn(language.name) ?? ""] ?? [])])).filter((option): option is string => Boolean(option));
    return values.length > 0 ? { status: "review", why: "Check the languages.", value: values.join(", "), values, source: "profile" } : empty();
  }

  if (key === "yearsExperience") {
    // All paid work, whatever it was, so it's never sure. What the user asked the profile to count answers "relevant" years.
    const total = answers.text.yearsExperience;
    if (RELEVANT.test(normalize(field.label))) return typeof answers.relevantYears === "number" ? yearsDraft(field, answers.relevantYears, why("Years of the work your profile looks for: check them.")) : empty(total ? `Your profile says ${total} years of work in all, not how many are like this job.` : EMPTY_WHY);
    return total ? yearsDraft(field, Number(total), why("All your paid work, whatever it was: check it.")) : empty();
  }

  let text = answers.text[key === "phone" && context.splitPhone ? "phoneNational" : (key as TextKey)] ?? "";
  if (key === "startDate" && !text) text = answers.text.noticePeriod ?? "";
  if (!text) return empty(why(EMPTY_WHY));

  if (isChoice(field)) {
    const candidates = key === "country" ? countryNames(text) : [text];
    const option = key === "phoneCountryCode" ? phoneCodeOption(field.options, text, answers.text.country ?? "") : matchOption(field.options, candidates);
    return option ? chosenOption(option, candidates, key === "howDidYouHear" ? "saved" : "profile") : empty(`None of the options matches “${text}”.`);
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
  // A list of places needs the country to tell one town from another.
  if (field.kind === "combobox") return { status: "review", why: why("Dossier picks it in the page’s list: check it."), value: key === "city" ? answers.text.location || text : text, source: "profile" };
  if (field.maxLength && text.length > field.maxLength) return { status: "review", why: `Cut to the field's ${field.maxLength} characters.`, value: text.slice(0, field.maxLength), source: "profile" };
  return found(text, key === "howDidYouHear" ? "saved" : "profile");
}

const AUTOFILL_WHY = "The page reads a resume here to fill itself in, which Dossier does instead.";

/**
 * File fields that aren't the resume's after all: the one the page fills
 * itself from, and a plain "Attachment" beside others.
 */
function fileOf(field: ScannedField, files: readonly ScannedField[]): Classification {
  const found = classifyField(field);
  if (found.type !== "answer" || found.key !== "resumeFile" || RESUME_WORDS.test(fileWords(field))) return found;
  const others = files.filter((other) => other !== field && !isAutofillFile(other));
  if (others.some((other) => RESUME_WORDS.test(fileWords(other)))) return { type: "unknown" };
  if (field.required && !others.some((other) => other.required)) return found;
  const another = others.some((other) => {
    const its = classifyField(other);
    return its.type === "answer" && its.key === "resumeFile";
  });
  return another || ANY_FILE.test(normalize(field.label)) ? { type: "unknown" } : found;
}

/** Text boxes and lists an AI draft can answer. */
const DRAFTABLE_KINDS: readonly FieldKind[] = ["text", "textarea", "number", "select", "radio", "buttons", "combobox"];

/**
 * What to do with each field: the answer, and whether it's for the user to
 * check, fill or leave. A field that already has a value on the page is left
 * alone; the user can still give it one in the window.
 */
export function planFill(fields: readonly ScannedField[], answers: Answers, lang = ""): PlannedField[] {
  const files = fields.filter((field) => field.kind === "file");
  const classified = fields.map((field) => ({ field, classification: field.kind === "file" ? fileOf(field, files) : classifyField(field) }));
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
    if (isAutofillFile(field) && !field.required) return { id: field.id, classification, ...skip(AUTOFILL_WHY), draftable: false };
    const draft = answerFor(field, classification, answers, lang, context);
    // Nothing is sure in a list nobody has seen open.
    if (draft.status === "fill" && field.kind === "combobox" && !isChoice(field)) return { id: field.id, classification, ...draft, status: "review", why: "Dossier picks it in the page’s list: check it.", draftable };
    const years = classification.type === "skillYears" && draft.status === "empty" && DRAFTABLE_KINDS.includes(field.kind);
    return { id: field.id, classification, ...draft, draftable: draftable || years };
  });
}

// (Xperia fork) The facts that limit what may be claimed: "never say I know
// Kubernetes" backs nothing, and "Docker, only in a proof of concept" backs
// Docker with that nuance. Found in code, in English and Spanish.
//
// What the profile doesn't mention is no limit: it's unknown, and asked.

/** `never`: not to be claimed. `qualified`: only with what `sentence` says of it. `terms`: what it's about. */
export type FactLimit = { kind: "never" | "qualified"; sentence: string; terms: string[] };

/** Lowercase, without accents: "Gestión" and "gestion" are one word. */
const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** A tool-like word: an acronym (AWS, CI/CD), letters with digits (B2B, ES6) or marks (C++, C#, Node.js). */
export const TOOL_LIKE = /^(?=.*\p{L})(?:.*\p{Lu}.*\p{Lu}|.*\p{L}.*\d|.*\d.*\p{L}|.*\p{L}[+#]|.*\p{L}\.\p{L})/u;

// All of these are matched on folded text.

/** Something not to be named at all, whatever else the profile says. */
const UNMENTIONABLE =
  /(?<!\bi )\b(?:never|do not|don['’]?t|avoid)\s+(?:ever\s+)?(?:mention|name|mentioning|naming)\b|\b(?:no|nunca|jamas|evita|evitar)\s+(?:mencion\w*|nombr\w*)\b/;

/** An order not to claim something; "I never say no" isn't one. */
const NEVER_CLAIM =
  /(?<!\bi )\b(?:never|do not|don['’]?t)\s+(?:ever\s+)?(?:claim|say|write|state|present|call|list|include|put|exaggerate|imply|pretend)\b|\b(?:no|nunca|jamas)\s+(?:digas?|decir|afirm\w+|pon|pongas?|poner|incluyas?|incluir|escribas?|escribir|exager\w+|present\w+|inventes?|inventar|finjas?|des a entender)\b/;

/** Words that, between "no" and "experience", turn it round: "no doubt my experience…", "no me falta experiencia". */
const NOT_A_DENIAL = "(?!(?:my|mi|mis|our|nuestra|doubt|duda|lack|falta|faltan|shortage|problem|problema|question|better|mejor|greater|mayor|is|was|es|era|fue)\\b)";

/** Saying the candidate has no experience with something; "no solo tengo experiencia en…" says they do. */
const NO_EXPERIENCE = new RegExp(
  `\\b(?:no|without|zero)\\s+(?:${NOT_A_DENIAL}[^\\s,;:]+\\s+){0,4}?experience\\b|\\b(?:sin|no|cero)\\s+(?!solo\\b|solamente\\b)(?:${NOT_A_DENIAL}[^\\s,;:]+\\s+){0,3}?experiencia\\b`,
);

/** Saying the candidate doesn't have or know something; "I don't have a problem with" isn't one. */
const NOT_HAD =
  /\bi(?:['’]ve never|\s+(?:do not|don['’]?t|have not|haven['’]?t|have never|never))\s+(?:yet\s+|really\s+|actually\s+)?(?:have|know|use|used|work|worked|touch|touched|do|done|try|tried|learn|learned|learnt)\b(?!\s+(?:(?:a|any|the)\s+)?(?:problem|issue|objection)s?\b)|\b(?:no|nunca|jamas)\s+(?:la |lo |las |los )?(?:tengo|conozco|domino|manejo|uso|he (?:usado|trabajado|tocado|hecho|utilizado|probado|llegado))\b(?!\s+(?:ningun\s+)?(?:problema|inconveniente|pega|reparo)s?\b)/;

/** "No sé Docker": with its accent, as "no se" is something else. */
const NO_SE = /(?<!\p{L})no sé(?!\p{L})/iu;

/** Where something was used, when that isn't a job. */
const NOT_WORK =
  "(?:proofs? of concept|pocs?|prototypes?|(?:personal|side|own|pet|hobby|toy) projects?|projects? of my own|pruebas? de concepto|prototipos?|proyectos? (?:personal(?:es)?|propios?|mios?|de aficion)|hobby|coursework|courses?|class(?:es)?|training|bootcamps?|university|college|degree|labs?|theory|demos?|tests?|cursos?|clases?|formacion|universidad|carrera|master|practicas|laboratorios?|teoria|pruebas)";
const FROM = "(?:in|for|on|at|during|from|with|as|through|en|para|durante|con|como|a nivel de|de)";
const SMALL = "(?:(?:a|an|the|my|some|one|two|un|una|unos|unas|mi|mis|el|la|los|las|small|couple of|few|pequeños?|pequenos?)\\s+){0,3}";

/** Used, but not in a job, said outright: it limits a claim whatever else the profile shows. */
const ONLY_ELSEWHERE = new RegExp(
  [
    `\\b(?:only|just(?=\\s+(?:in|for|on|an?)\\b)|solely|solo|unicamente|solamente|exclusivamente)\\s+(?:used\\s+|done\\s+|usad[oa]\\s+)?(?:${FROM}\\s+)?${SMALL}(?:\\w+\\s+)?${NOT_WORK}\\b`,
    // "I've only used it in a course", "solo lo he tocado en un curso".
    `\\b(?:only|solo|solamente)\\s+(?:[^\\s,;:.]+\\s+){1,5}?(?:in|for|on|at|during|en|para|durante)\\s+${SMALL}(?:\\w+\\s+)?${NOT_WORK}\\b`,
    `\\b${NOT_WORK}\\s+(?:only|solo|solamente|unicamente)\\b`,
    "\\b(?:only|solo|solamente)\\s+(?:at\\s+|a\\s+|un\\s+|con\\s+)?(?:(?:an?|nivel)\\s+)?(?:the\\s+)?(?:basics?|academic(?:ally)?|theoretical(?:ly)?|basico|teorico|academico|lo basico|nociones)\\b",
    "\\b(?:basic level|basic knowledge|nivel basico|conocimientos? basicos?|nociones basicas)\\b",
    "\\b(?:no|without|sin)\\s+experien(?:ce|cia)\\s+(?:in|en)\\s+(?:production|produccion|a job|un empleo)\\b",
    "\\b(?:not|never)\\s+(?:used\\s+)?(?:in|at|for)\\s+(?:a\\s+|any\\s+|my\\s+)?(?:(?:paid|real)\\s+)?(?:job|work|production|employer)\\b|\\bnot professionally\\b",
    "\\b(?:no|nunca)\\s+(?:en|para)\\s+(?:un\\s+|ningun\\s+|mi\\s+|el\\s+)?(?:empleo|trabajo|puesto|produccion|empresa)\\b|\\bno profesionalmente\\b",
  ].join("|"),
);

/** Used outside a job, mentioned in passing ("a RAG assistant, a personal project, with Docker"): it limits what no job shows. */
const ELSEWHERE = /\b(?:proofs? of concept|pocs?|(?:personal|side|own|pet|hobby|toy) projects?|projects? of my own|pruebas? de concepto|proyectos? (?:personal(?:es)?|propios?|mios?|de aficion))\b/;

/** Used in a job too, so nothing is limited: "in a job, in class and in projects of my own". */
const AT_WORK = /\b(?:(?:in|at|for) (?:(?:a|my|any|every|previous|last) )*(?:paid )?(?:job|work|employer)s?|professionally|in production|en (?:(?:un|mi|el|varios|mis|anterior) )*(?:empleo|trabajo|puesto)s?|en (?:la |una )?empresas?|en produccion|profesionalmente)\b/;

/** What a text says beside something to give it its nuance: where it was used, or that it's still being learned. */
const NUANCE =
  /\b(?:proofs? of concept|pocs?|prototyp\w*|prototip\w*|(?:personal|side|own|pet|hobby|toy) (?:projects?|work|time)|projects? of my own|on my own|in my own time|hobby|coursework|courses?|bootcamps?|labs?|demos?|pilots?|pruebas? de concepto|proyectos? (?:personal(?:es)?|propios?|mios?|de aficion)|por mi cuenta|en mi tiempo|curso\w*|laboratorio\w*|piloto\w*|learning|aprendiendo|not professionally|not in (?:a |any )?(?:job|production)|no en (?:un |ningun )?(?:empleo|trabajo|produccion)|basics?|nociones|basico\w*)\b/;

/** Whether a limit asks never to name what it's about, even what the profile shows. */
export const isUnmentionable = (limit: FactLimit): boolean => limit.kind === "never" && UNMENTIONABLE.test(fold(limit.sentence));

/** Whether a nuance is said outright ("only", "not in a job"), rather than in passing. */
export const isOutright = (limit: FactLimit): boolean => ONLY_ELSEWHERE.test(fold(limit.sentence));

/** Whether a text gives something the nuance a qualified fact asks for. */
export const hasNuance = (text: string): boolean => NUANCE.test(fold(text));

/** How a requirement the user marked "I don't have this" reads among the facts (GAP_FACT_PREFIX in src/lib/profile-data.ts). */
const GAP = /^i don['’]t have this:\s*/i;

type Kind = FactLimit["kind"] | null;

function kindOf(text: string, workplaces: readonly string[] = []): Kind {
  const folded = fold(text);
  if (GAP.test(text) || UNMENTIONABLE.test(folded)) return "never";
  if (ONLY_ELSEWHERE.test(folded)) return "qualified";
  if (NEVER_CLAIM.test(folded) || NO_EXPERIENCE.test(folded) || NOT_HAD.test(folded) || NO_SE.test(text)) return "never";
  return ELSEWHERE.test(folded) && !AT_WORK.test(folded) && !workplaces.some((name) => name.trim() && folded.includes(fold(name.trim()))) ? "qualified" : null;
}

/** Orders and "no experience" limit even when what they're about has no name; "I don't have a car" is just a fact. */
const limitsUnnamed = (text: string) => {
  const folded = fold(text);
  return GAP.test(text) || UNMENTIONABLE.test(folded) || NEVER_CLAIM.test(folded) || NO_EXPERIENCE.test(folded);
};

const WORD = /[\p{L}\p{N}][\p{L}\p{N}&'’.+#/-]*/gu;
const tidy = (word: string) => word.replace(/['’]s$/, "").replace(/[.'’/-]+$/, "");

/** Words that look like a name or a tool in a limit, and aren't what it's about. */
const NOT_TERMS = new Set([
  "i", "i'm", "i've", "i’m", "i’ve", "poc", "pocs", "cv", "ok", "api", "apis", "mvp", "pdf", "saas", "b2b", "kpi", "kpis", "usa", "uk", "eu", "ue", "eg", "e.g", "i.e", "p.ej", "ej", "etc",
  "january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december",
]);

/** Words a sentence starts with that aren't a name: articles, pronouns, and the verbs facts start with. */
const COMMON_STARTS = new Set([
  "a", "an", "the", "my", "me", "it", "this", "that", "in", "on", "at", "for", "with", "only", "just", "never", "no", "not", "do", "don't", "don’t", "please", "used", "built", "made", "did", "wrote", "worked", "work", "ran", "have", "had", "some", "all", "zero", "without", "avoid", "note", "important", "experience", "knowledge", "personal", "side", "own", "proof",
  "un", "una", "unos", "unas", "el", "la", "los", "las", "lo", "mi", "mis", "yo", "en", "con", "para", "por", "solo", "nunca", "jamas", "sin", "ojo", "nota", "importante", "experiencia", "conocimientos", "trabajo", "proyecto", "proyectos", "prueba", "pruebas", "he", "hice", "tengo", "uso", "evita", "cero", "todo", "eso", "esto",
]);

/** Whether a first word reads as a verb about the past ("Implemented", "Desarrollé"), not a name. */
const verbLike = (word: string) => /(?:ed|(?<!spr)ing|[éí])$/u.test(word.toLowerCase());

/** The names in a text: the profile's skills it mentions, tool-like words, and capitalised words, those in a row as one. */
function namesIn(text: string, skillNames: readonly string[]): string[] {
  const found: string[] = [];
  const add = (term: string) => {
    const trimmed = term.trim();
    if (trimmed && !NOT_TERMS.has(fold(trimmed)) && !found.some((entry) => fold(entry) === fold(trimmed))) found.push(trimmed);
  };
  const folded = fold(text);
  for (const name of skillNames) {
    const trimmed = name.trim();
    if (!trimmed) continue;
    const at = (source: string, target: string, flags: string) => new RegExp(`(?<![\\p{L}\\p{N}])${target.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}+#])`, flags).test(source);
    // A short one ("Go", "R") as written, so everyday words aren't it.
    if (trimmed.length <= 3 ? at(text, trimmed, "u") : at(folded, fold(trimmed), "u")) add(trimmed);
  }
  // What's in quotes is what it's about: never say "expert".
  for (const match of text.matchAll(/["“«]([^"”»]{1,60})["”»]/g)) add(match[1]);

  let run: string[] = [];
  let end = -1;
  const close = () => {
    if (run.length > 0) add(run.join(" "));
    run = [];
  };
  const words = [...text.matchAll(WORD)];
  words.forEach((match, index) => {
    const word = tidy(match[0]);
    const first = index === 0 || /[.!?:]["”’»)]?\s+$/.test(text.slice(0, match.index));
    const plain = fold(word);
    const name = !NOT_TERMS.has(plain) && (TOOL_LIKE.test(word) || (/^\p{Lu}/u.test(word) && !(first && (COMMON_STARTS.has(plain) || verbLike(word)))));
    // In a row: nothing but a space between them.
    if (!name || (run.length > 0 && text.slice(end, match.index) !== " ")) close();
    if (name) run.push(word);
    end = match.index + match[0].length;
  });
  close();
  // "Power BI" holds "BI": the longer name says it.
  return found.filter((term) => !found.some((other) => other !== term && other.length > term.length && fold(other).split(" ").includes(fold(term)) && !skillNames.some((name) => fold(name) === fold(term))));
}

/** "Docker, Helm y Kubernetes:" at a sentence's start: what the rest is about. */
const LEAD = /^\s*([^:.!?\n]{1,60}):\s+(?=\S)/u;

function leadTerms(text: string): string[] {
  const lead = GAP.test(text) ? null : LEAD.exec(text)?.[1].trim();
  if (!lead || kindOf(lead)) return [];
  const parts = lead.split(/\s*(?:,|\/(?=\s)|\s(?:and|y|e|&)\s)\s*/).map((part) => part.trim()).filter(Boolean);
  // "Note:", "About my level:": a heading, not a name.
  return parts.filter((part) => part.split(/\s+/).length <= 4 && !COMMON_STARTS.has(fold(part.split(/\s+/)[0])) && !/^(?:about|level|nivel|sobre|cuidado|warning)\b/i.test(fold(part)));
}

/** A requirement the user doesn't have, as names: those in it, or the whole of a short one ("Stakeholder management"). */
function gapTerms(text: string, skillNames: readonly string[]): string[] {
  const asked = text.replace(GAP, "").replace(/[.\s]+$/, "");
  const short = asked.replace(/^(?:proven |strong |solid |good )?(?:experience|knowledge|experiencia|conocimientos?|dominio)\s+(?:with|of|in|on|en|con|de|sobre)\s+/i, "");
  const inside = namesIn(short, skillNames).filter((term) => term !== short || short.split(/\s+/).length <= 4);
  // A sentence's first word is capitalised by its grammar: it only counts when it reads as a name, or as the first of a few.
  const listed = (term: string) => short !== asked || /^(?:,|\/|\s(?:and|or|y|o|e)\s)/.test(short.slice(term.length));
  const names = inside.filter((term) => !short.startsWith(term) || listed(term) || TOOL_LIKE.test(term) || term === short || skillNames.some((name) => fold(name) === fold(term)));
  if (names.length > 0) return names;
  return short && short.split(/\s+/).length <= 4 ? [short] : [];
}

/** What a limit is about. */
function termsOf(text: string, kind: FactLimit["kind"], skillNames: readonly string[]): string[] {
  if (GAP.test(text)) return gapTerms(text, skillNames);
  const lead = leadTerms(text);
  const folded = fold(text);
  // "Docker: used in a personal project with Python" is about Docker; an order may be about anything in it.
  if (lead.length > 0 && (kind === "qualified" || !(NEVER_CLAIM.test(folded) || UNMENTIONABLE.test(folded)))) return lead;
  return namesIn(text, skillNames);
}

/** Sentences: split at full stops, line ends and semicolons. */
const sentencesOf = (text: string) => text.split(/(?<=[.!?])\s+(?=\S)|\n+|;\s+/).map((sentence) => sentence.trim()).filter(Boolean);

/** Where a sentence turns: "no Kubernetes, but Docker at work". */
const TURN = /,?\s+(?:but|pero|although|though|aunque|however|sin embargo)\s+/i;

/** "Only in a proof of concept.", "Not in a job.": it's about the sentence before. */
const FRAGMENT = /^\s*(?:only|just|solo|sólo|solamente|únicamente|not|never|no|nunca)\s/iu;

/**
 * The facts without the sentences that limit them, and those limits.
 * `workplaces` are the profile's employers: something used at one of them and
 * in a personal project isn't limited to the project.
 */
export function splitFacts(texts: readonly string[], skillNames: readonly string[], workplaces: readonly string[] = []): { facts: string[]; limits: FactLimit[] } {
  const facts: string[] = [];
  const limits: FactLimit[] = [];
  for (const text of texts) {
    // Data rather than sentences, such as the job preferences a reply is checked against.
    if (/^\s*[{[]/.test(text)) {
      facts.push(text);
      continue;
    }
    // A requirement the user doesn't have is one thing, whatever its punctuation.
    const sentences = GAP.test(text.trim()) ? [text.trim()] : sentencesOf(text);
    const kept: string[] = [];
    let limited = false;
    sentences.forEach((sentence, index) => {
      for (const part of partsOf(sentence, skillNames, workplaces)) {
        if (!part.kind) {
          kept.push(part.text);
          continue;
        }
        let { text: said, terms } = part;
        // A fragment is about what the sentence before names, which it then limits too.
        if (terms.length === 0 && part.kind === "qualified" && index > 0 && FRAGMENT.test(said) && kept.at(-1) === sentences[index - 1]) {
          terms = namesIn(sentences[index - 1], skillNames);
          if (terms.length > 0) said = `${kept.pop()} ${said}`;
        }
        if (terms.length === 0 && !limitsUnnamed(said)) {
          kept.push(part.text);
          continue;
        }
        limited = true;
        limits.push({ kind: part.kind, sentence: said, terms });
      }
    });
    // Untouched as the user wrote it when nothing in it limits.
    if (!limited) facts.push(text);
    else if (kept.length > 0) facts.push(kept.join(" "));
  }
  return { facts, limits };
}

/** A sentence's parts, each with what it is: the whole of it, unless it turns ("but") from one thing to another. */
function partsOf(sentence: string, skillNames: readonly string[], workplaces: readonly string[]): { kind: Kind; text: string; terms: string[] }[] {
  const whole = (kind: Kind) => [{ kind, text: sentence, terms: kind ? termsOf(sentence, kind, skillNames) : [] }];
  if (GAP.test(sentence)) return whole("never");
  const clauses = sentence.split(TURN).map((clause) => clause.trim()).filter(Boolean);
  if (clauses.length < 2) return whole(kindOf(sentence, workplaces));
  const parts = clauses.map((clause) => {
    const kind = kindOf(clause, workplaces);
    return { kind, text: clause, terms: kind ? termsOf(clause, kind, skillNames) : [] };
  });
  if (parts.every((part) => !part.kind)) return whole(null);
  // "Used Docker, but only in a proof of concept": the nuance is about the rest of its sentence.
  if (parts.some((part) => part.kind === "qualified" && part.terms.length === 0)) return [{ kind: "qualified", text: sentence, terms: namesIn(sentence, skillNames) }];
  return parts;
}

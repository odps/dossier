// (Xperia fork) The questions Dossier words itself, without AI, in the
// language the user reads studies in (Settings → studyLanguage): Spanish or
// English, the two this fork is used in.

export type QuestionWords = {
  /** Text for a skill postings keep asking for, and why it's asked. */
  skill: (skill: string) => string;
  skillWhy: (count: number, companies: readonly string[]) => string;
  /** A claim in a document, by what makes it one to confirm. */
  claim: (quote: string) => string;
  notInProfile: (terms: readonly string[]) => string;
  withoutNuance: (limit: string) => string;
  suggested: (quote: string) => string;
  suggestedWhy: (terms: readonly string[]) => string;
  removed: (terms: readonly string[]) => string;
  /** (Xperia fork) A document says what the posting tells AI tools to write. */
  planted: (words: string) => string;
};

const ENGLISH: QuestionWords = {
  skill: (skill) => `Do you have experience with ${skill}?`,
  skillWhy: (count, companies) => `${count} postings ask for it${companies.length > 0 ? ` (${companies.join(", ")})` : ""}, and your profile doesn't mention it. That doesn't mean you don't have it: say where you've used it.`,
  claim: (quote) => `Is this right? “${quote}”`,
  notInProfile: (terms) => `Your profile doesn't mention it: ${terms.join(", ")}.`,
  withoutNuance: (limit) => `You told Dossier “${limit}”, and the text doesn't say so.`,
  suggested: (quote) => `The review would write this. Is it right? “${quote}”`,
  suggestedWhy: (terms) => `It isn't in your documents or your profile, so it wasn't put in: ${terms.join(", ")}.`,
  removed: (terms) => `The review would leave it out, as your profile doesn't mention it${terms.length > 0 ? `: ${terms.join(", ")}` : ""}. It stays until you say.`,
  planted: (words) => `The posting tells AI tools to write “${words}”, and this says it: employers use that to spot applications written by AI. If you didn't mean it, say no and it comes out.`,
};

const SPANISH: QuestionWords = {
  skill: (skill) => `¿Tienes experiencia con ${skill}?`,
  skillWhy: (count, companies) => `Lo piden ${count} ofertas${companies.length > 0 ? ` (${companies.join(", ")})` : ""} y tu perfil no lo menciona. Eso no significa que no lo tengas: di dónde lo has usado.`,
  claim: (quote) => `¿Es así? «${quote}»`,
  notInProfile: (terms) => `Tu perfil no lo menciona: ${terms.join(", ")}.`,
  withoutNuance: (limit) => `Le dijiste a Dossier «${limit}», y el texto no lo dice.`,
  suggested: (quote) => `La revisión escribiría esto. ¿Es así? «${quote}»`,
  suggestedWhy: (terms) => `No está en tus documentos ni en tu perfil, así que no se ha puesto: ${terms.join(", ")}.`,
  removed: (terms) => `La revisión lo quitaría porque tu perfil no lo menciona${terms.length > 0 ? `: ${terms.join(", ")}` : ""}. Se queda hasta que digas algo.`,
  planted: (words) => `La oferta pide a las IA que escriban «${words}», y esto lo dice: las empresas lo usan para detectar candidaturas escritas por IA. Si no era tu intención, responde que no y se quita.`,
};

/** The words for a language as the user wrote it in Settings. */
export const questionWords = (studyLanguage: string): QuestionWords => (/^\s*(?:spanish|español|espanol|castellano|es)\b/i.test(studyLanguage) ? SPANISH : ENGLISH);

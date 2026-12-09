import { Tone } from "@/generated/prisma/enums";

/** Cover letter tones (NEW-6, SET-6), with the sign-off each one uses (APP-10). */
export const TONES: Record<Tone, { label: string; description: string; signOff: string }> = {
  [Tone.WARM]: { label: "Warm", description: "Personal and upbeat.", signOff: "Warm regards," },
  [Tone.DIRECT]: { label: "Direct", description: "Short sentences, straight to the point.", signOff: "Best," },
  [Tone.FORMAL]: { label: "Formal", description: "Traditional and polished.", signOff: "Kind regards," },
};

/** Each tone's sign-off in Spanish (Xperia): a warm letter in Spain still closes politely. */
const SPANISH_SIGN_OFFS: Record<Tone, string> = {
  [Tone.WARM]: "Un cordial saludo,",
  [Tone.DIRECT]: "Saludos,",
  [Tone.FORMAL]: "Atentamente,",
};

/** Whether a document's language (as settings or the posting name it) is Spanish. */
export const isSpanish = (language: string | null | undefined) => /^(?:spanish|español|espanol|castellano|es)(?:$|[\s(-])/i.test(language?.trim() ?? "");

/** The tone's own sign-off in the document's language: Spanish for Spanish, English otherwise. */
export function toneSignOff(tone: Tone, language: string | null | undefined): string {
  return isSpanish(language) ? SPANISH_SIGN_OFFS[tone] : TONES[tone].signOff;
}

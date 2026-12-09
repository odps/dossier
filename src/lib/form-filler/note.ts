// (Xperia fork) The note the /fill window leaves on the application after
// filling a form: where, how much, and which files, never the values; and,
// only when the user asks to save them, the answers to the questions in
// words, to reuse on the next form.

/** Notes are as long as the notes tab allows. */
const NOTE_MAX = 5000;

export type FillNote = {
  host: string;
  filled: number;
  /** Fields left for the user, or to check. */
  review: number;
  attached: ("resume" | "letter")[];
  /** Questions and answers to keep, when the user asked to. */
  answers: { question: string; answer: string }[];
};

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

export function fillNote({ host, filled, review, attached, answers }: FillNote): string {
  const files = attached.map((file) => (file === "resume" ? "the tailored resume" : "the cover letter"));
  const lines = [
    `Filled the application form on ${host} with Dossier: ${plural(filled, "field", "fields")}${review > 0 ? `, ${review} left to check or fill by hand` : ""}.${files.length > 0 ? ` Attached ${files.join(" and ")}.` : ""} Dossier doesn't submit forms: check it was sent.`,
  ];
  if (answers.length > 0) {
    lines.push("Answers given:");
    for (const { question, answer } of answers) lines.push(`${question.trim()}\n${answer.trim()}`);
  }
  const text = lines.join("\n\n");
  return text.length > NOTE_MAX ? `${text.slice(0, NOTE_MAX - 1)}…` : text;
}

/** A host name as the note may name it: letters, digits, dots, hyphens and a port. */
export const HOST = /^[a-z0-9.-]{1,253}(:\d{1,5})?$/i;

/* eslint-disable @typescript-eslint/no-unused-vars -- TODO(F4): stubs, with their final signatures. */

import type { Unit } from "@/lib/application-data";

// (Xperia fork) What a recruiter would mind in a resume and letter that code
// can find: a letter too long, clichés, the letter repeating the resume.

export type StyleFinding = {
  document: "RESUME" | "COVER_LETTER";
  unitId: string;
  rule: "length" | "cliche" | "em-dash" | "repeats-resume" | "address" | "empty";
  detail: string;
};

export function checkStyle(resume: readonly Unit[], letter: readonly Unit[]): StyleFinding[] {
  return [];
}

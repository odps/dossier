/* eslint-disable @typescript-eslint/no-unused-vars -- TODO(F1): stubs, with their final signatures. */

import type { FactorAnswers } from "./factors";

// (Xperia fork) The years of experience a posting asks for, read in code
// from English and Spanish, and held against the years the profile has:
// models add up dates badly (#279).

/** The years one line asks for; the lowest of a range, null when it asks for none. */
export function yearsInLine(line: string): number | null {
  return null;
}

/** The most years any of these requirements asks for. */
export function requiredYears(lines: readonly string[]): number | null {
  return null;
}

/** The same from a posting's free text, without its optional lines and what it says of the company. */
export function yearsAskedInText(description: string): number | null {
  return null;
}

/** The answers with the requirements about years judged by what the profile has. It only ever lowers them. */
export function withYears(answers: FactorAnswers, have: { relevantMonths: number | null; skillYears: ReadonlyMap<string, number> }): FactorAnswers {
  return answers;
}

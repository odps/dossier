/* eslint-disable @typescript-eslint/no-unused-vars -- TODO(F1): stubs, with their final signatures. */

import type { scoringState } from "@/lib/scoring/questions";

import type { Task } from "./prompt-parts";

// (Xperia fork) A second, sceptical look at a posting that scored well: each
// line said to be covered is checked against the profile again. It can only
// lower a line, never raise it.

export const VERIFY_FIT_VERSION = "verify-fit@1";

export type VerifyFitInput = {
  title: string;
  company: string;
  /** Only the lines covered or partly covered, with what was said to cover them. */
  lines: { index: number; text: string; evidence: string; covered: boolean }[];
  candidate: ReturnType<typeof scoringState>["candidate"];
  /** The language of `verdict` and each `why` (Settings' study language). */
  language: string;
};
export type VerifyFitResult = { checks: { index: number; verdict: "holds" | "partly" | "no"; quote: string; why: string }[]; verdict: string };

export const verifyFit: Task<VerifyFitInput, VerifyFitResult> = async (provider, input, options) => {
  throw new Error("verify-fit: not implemented");
};

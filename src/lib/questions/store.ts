import "server-only";

/* eslint-disable @typescript-eslint/no-unused-vars -- TODO(F4): stubs, with their final signatures. */

import { createHash } from "node:crypto";

import { normalizeExact } from "@/lib/form-filler/match";

import type { QuestionData, QuestionKind, QuestionView } from "./types";

// (Xperia fork) The questions for the user, in the database: each once, by
// its key, with its text and answer encrypted (QUESTION in src/lib/secrets.ts).

/** Asks it, unless it was asked before, whatever became of it. */
export async function ask(question: { key: string; kind: QuestionKind; applicationId?: string | null; text: string; why?: string; data?: QuestionData }): Promise<void> {}

/** undefined: all open ones; a string: that application's "confirm" ones. */
export async function openQuestions(applicationId?: string): Promise<QuestionView[]> {
  return [];
}

export async function countOpenQuestions(): Promise<number> {
  return 0;
}

/** "form:<hash>": the same for the same words and options, whatever the form; `company` for a question only about that one. */
export function formQuestionKey(label: string, options: readonly string[], company?: string): string {
  const parts = [normalizeExact(label), options.map(normalizeExact), company ? normalizeExact(company) : ""];
  return `form:${createHash("sha256").update(JSON.stringify(parts)).digest("hex")}`;
}

/** What the user answered to a form's question before. */
export async function rememberedAnswer(key: string): Promise<{ text: string; at: Date } | null> {
  return null;
}

/** Keeps an answer for the next form that asks the same; `company` null for any. */
export async function rememberAnswer(input: { label: string; options: readonly string[]; company: string | null; answer: string }): Promise<void> {}

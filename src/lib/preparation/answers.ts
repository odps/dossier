import "server-only";

import { createHash } from "node:crypto";

import { getAiProvider } from "@/lib/ai";
import { AiError } from "@/lib/ai/errors";
import { loadTaskOptions } from "@/lib/ai/task-options";
import { ANSWER_FORM_VERSION, answerForm, MAX_FORM_QUESTIONS, onlyTheUsers, type FormAnswerDraft, type FormQuestion } from "@/lib/ai/tasks/answer-form";
import { profileForPrompt } from "@/lib/ai/tasks/prompt-parts";
import { extractedOf } from "@/lib/application-data";
import { loadFormAnswers } from "@/lib/form-filler/context";
import { answerRef, sameRef } from "@/lib/form-filler/prepared";
import { normalize, planFill, type PlannedField } from "@/lib/form-filler/match";
import type { FieldKind, ScannedField } from "@/lib/form-filler/types";
import { isLeftAlone } from "@/lib/form-filler/window";
import { prisma } from "@/lib/prisma";
import { loadFactTexts } from "@/lib/profile-data";
import { ask, formQuestionKey, rememberedAnswer } from "@/lib/questions/store";

import { isWaiting, loadPreparation, saveAnswers } from "./store";
import type { PreparedAnswer } from "./types";

// (Xperia fork) A form's answers, field by field: what the user answered to
// the same question before, what the profile says, an AI draft, or nothing,
// with what's missing. What's always the user's (consent, sensitive and
// diversity questions, files) isn't among them.

/** Kinds with one answer in words or from a list, which a shared question can ask for. */
const SINGLE: readonly FieldKind[] = ["text", "email", "tel", "url", "number", "date", "textarea", "select", "radio", "buttons", "combobox"];
/** Kinds an AI draft may answer: in words, or from a list it can see. */
const DRAFTED: readonly FieldKind[] = ["text", "textarea", "select", "radio", "buttons"];

/** Questions about this company, whose answer is no use for another: "Why Acme?", "¿Por qué quieres trabajar con nosotros?" */
const ABOUT_THEM = /\b(why (us|this|do you want|would you like|are you interested)|this (company|team|opportunity)|our|(with|for|join|joining|about) us|por que (nosotros|quieres|te interesa|te gustaria)|con nosotros|nuestr[oa]s?|est[ae] (empresa|equipo))\b/;

function isAboutCompany(label: string, company: string): boolean {
  const text = normalize(label);
  const name = normalize(company);
  return (name.length > 2 && ` ${text} `.includes(` ${name} `)) || ABOUT_THEM.test(text);
}

/** A field's label for people, when it has none of its own. */
const labelOf = (field: ScannedField) => field.label || field.placeholder || field.name;

type Entry = { field: ScannedField; row: PlannedField };

/** The fields that get an answer. The letter is the document itself, never a copy of it. */
function answered(fields: readonly ScannedField[], plan: readonly PlannedField[]): Entry[] {
  return fields.flatMap((field, index) => {
    const row = plan[index];
    const { classification } = row;
    if (field.kind === "file" || field.hasValue || isLeftAlone(row) || classification.type === "eeo") return [];
    if (classification.type === "answer" && classification.key === "coverLetterText") return [];
    return labelOf(field) ? [{ field, row }] : [];
  });
}

const keyOf = (field: ScannedField, company: string) => {
  const about = isAboutCompany(field.label, company);
  return { key: formQuestionKey(labelOf(field), field.options, about && company ? company : undefined), about };
};

/** What the user answered to the form's questions before, by field id. */
async function rememberedFor(fields: readonly ScannedField[], plan: readonly PlannedField[], company: string): Promise<Map<string, string>> {
  const found = new Map<string, string>();
  for (const { field, row } of answered(fields, plan)) {
    // What the profile says as it is needs no other answer.
    if (row.status === "fill" || !SINGLE.includes(field.kind)) continue;
    // One kept for this company comes before the one for any.
    const own = company ? await rememberedAnswer(formQuestionKey(labelOf(field), field.options, company)) : null;
    const answer = own ?? (keyOf(field, company).about ? null : await rememberedAnswer(formQuestionKey(labelOf(field), field.options)));
    if (answer?.text) found.set(field.id, answer.text);
  }
  return found;
}

/** The questions left for an AI draft, required ones first. */
function questionsToDraft(fields: readonly ScannedField[], plan: readonly PlannedField[], has: (id: string) => boolean): FormQuestion[] {
  return answered(fields, plan)
    .filter(({ field, row }) => row.value === "" && !has(field.id) && DRAFTED.includes(field.kind) && (field.options.length > 0 || (field.kind !== "select" && field.kind !== "radio" && field.kind !== "buttons")))
    // A field the plan knows but the profile leaves empty (a postal code) is a fact, not something to write.
    .filter(({ field, row }) => row.draftable || row.classification.type === "question" || row.classification.type === "skillYears" || (row.classification.type === "unknown" && field.options.length > 0))
    .sort((a, b) => Number(b.field.required) - Number(a.field.required))
    .map(({ field }) => ({ id: field.id, label: labelOf(field), description: field.description, options: field.options, maxLength: field.maxLength && field.maxLength <= 4000 ? field.maxLength : null }));
}

/** Every field's answer, as it's kept for the queue and for the form. */
function answersFrom({ fields, plan, remembered, drafts, company }: { fields: readonly ScannedField[]; plan: readonly PlannedField[]; remembered: ReadonlyMap<string, string>; drafts: ReadonlyMap<string, FormAnswerDraft>; company: string }): PreparedAnswer[] {
  return answered(fields, plan).flatMap(({ field, row }): PreparedAnswer[] => {
    const base = { ref: answerRef(field), required: field.required, questionKey: SINGLE.includes(field.kind) ? keyOf(field, company).key : null };
    const before = remembered.get(field.id);
    if (before !== undefined) return [{ ...base, value: before.slice(0, 4000), by: "saved", review: true, evidence: "", missing: "" }];
    if (row.value !== "" || row.values?.length) {
      // Too long to keep beside the profile that has it: the form gets it from there.
      if (row.value.length > 4000) return [];
      return [{ ...base, value: row.value, ...(row.values ? { values: row.values } : {}), by: "profile", review: row.status === "review", evidence: row.why.slice(0, 400), missing: "" }];
    }
    const draft = drafts.get(field.id);
    if (draft?.value) return [{ ...base, value: draft.value, by: "ai", review: true, evidence: draft.evidence, missing: draft.missing }];
    const own = onlyTheUsers({ label: labelOf(field), description: field.description, options: field.options });
    const missing = draft?.missing || own || (row.classification.type === "question" ? "" : row.why);
    return [{ ...base, value: "", by: "profile", review: false, evidence: "", missing: missing.slice(0, 500) }];
  });
}

/** Asks the user, once for every form that asks the same, what a required field still needs. */
async function askForMissing(fields: readonly ScannedField[], answers: readonly PreparedAnswer[], company: string): Promise<void> {
  for (const answer of answers) {
    if (!isWaiting(answer) || !answer.questionKey) continue;
    const field = fields.find((entry) => keyOf(entry, company).key === answer.questionKey);
    if (!field) continue;
    const { about } = keyOf(field, company);
    await ask({
      key: answer.questionKey,
      kind: "form",
      applicationId: null,
      text: labelOf(field).slice(0, 1000),
      why: answer.missing,
      data: { options: field.options, required: true, ...(about && company ? { company } : {}) },
    });
  }
}

/**
 * Answers an application's form and keeps the answers with it: one AI call
 * at most, and none when nothing it would answer from has changed. An AI
 * failure keeps the rest, and is thrown after. `language` is the form's, when
 * it's known; else each answer is in its question's.
 */
export async function makeAnswers(
  applicationId: string,
  fields: readonly ScannedField[],
  { lang = "", language = null, asks, signal }: { lang?: string; language?: string | null; /** Whether what's missing becomes questions in the queue. */ asks: boolean; signal: AbortSignal },
): Promise<PreparedAnswer[]> {
  const application = await prisma.application.findUniqueOrThrow({ where: { id: applicationId } });
  const [{ answers, profile }, facts, row, stored] = await Promise.all([
    loadFormAnswers(applicationId),
    loadFactTexts(applicationId),
    prisma.preparation.findUnique({ where: { applicationId }, select: { answeredWith: true } }),
    loadPreparation(applicationId),
  ]);
  const { company, postingText: posting } = application;
  const plan = planFill(fields, answers, lang);
  const remembered = await rememberedFor(fields, plan, company);

  const basis = JSON.stringify([fields, answers, [...remembered], profileForPrompt(profile), facts, posting, language]);
  const answeredWith = `${ANSWER_FORM_VERSION} ${createHash("sha256").update(basis).digest("hex")}`;
  if (stored && stored.answers.length > 0 && row?.answeredWith === answeredWith) return stored.answers;

  const own = (stored?.answers ?? []).filter((answer) => answer.by === "user" && !isWaiting(answer) && answer.value !== "");
  const refs = new Map(fields.map((field) => [field.id, answerRef(field)]));
  const questions = questionsToDraft(fields, plan, (id) => remembered.has(id) || own.some((answer) => sameRef(answer.ref, refs.get(id)!))).slice(0, MAX_FORM_QUESTIONS);
  const drafts = new Map<string, FormAnswerDraft>();
  let failure: AiError | null = null;
  if (questions.length > 0) {
    try {
      const [provider, options] = await Promise.all([getAiProvider(), loadTaskOptions()]);
      const { data } = await answerForm(provider, { profile, extracted: extractedOf(application), facts, posting, questions }, { ...options, language, signal });
      for (const draft of data) drafts.set(draft.id, draft);
    } catch (error) {
      if (!(error instanceof AiError) || signal.aborted) throw error;
      failure = error;
    }
  }
  const made = answersFrom({ fields, plan, remembered, drafts, company });
  // Without its drafts it's tried again the next time.
  await saveAnswers(applicationId, made, failure ? "" : answeredWith);
  const kept = (await loadPreparation(applicationId))?.answers ?? made;
  if (asks) await askForMissing(fields, kept, company);
  if (failure) throw failure;
  return kept;
}

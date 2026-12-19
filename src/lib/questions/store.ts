import "server-only";

import { createHash, createHmac } from "node:crypto";

import { Prisma } from "@/generated/prisma/client";
import { normalizeExact } from "@/lib/form-filler/match";
import { deriveKey } from "@/lib/keys";
import { prisma } from "@/lib/prisma";
import { decryptSecret, encryptSecret, QUESTION } from "@/lib/secrets";

import { QUESTION_KINDS, questionContentSchema, type QuestionData, type QuestionKind, type QuestionView } from "./types";

// (Xperia fork) The questions for the user, in the database: each once, by
// its key, with its text and answer encrypted (QUESTION in src/lib/secrets.ts).

type Content = ReturnType<typeof questionContentSchema.parse>;

const clip = (text: string, max: number) => (text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`);

/** A question's content, encrypted; what's too long is cut rather than lost. */
export const sealContent = (content: Content): string =>
  encryptSecret(QUESTION, JSON.stringify(questionContentSchema.parse({ ...content, text: clip(content.text.trim(), 1000), why: clip(content.why.trim(), 500), answer: content.answer.slice(0, 4000) })));

/** Null when there's none, or it can't be read (DOSSIER_SECRET changed): then it counts as not there. */
export function openContent(stored: string | null): Content | null {
  if (!stored) return null;
  try {
    const parsed = questionContentSchema.safeParse(JSON.parse(decryptSecret(QUESTION, stored)));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Of a part's text, to tell whether it changed since a question about it. */
export const unitTextHash = (text: string): string => createHash("sha256").update(text).digest("hex").slice(0, 32);

const alreadyThere = (error: unknown) => error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";

/** Asks it, unless it was asked before, whatever became of it. */
export async function ask(question: { key: string; kind: QuestionKind; applicationId?: string | null; text: string; why?: string; data?: QuestionData }): Promise<void> {
  const { key, kind, text, why = "", data = {} } = question;
  const sealed = () => sealContent({ text, why, data, answer: "" });
  const before = await prisma.question.findUnique({ where: { key }, select: { id: true, status: true, contentEnc: true } });
  if (before) {
    // An open one that can't be read any more is asked anew.
    if (before.status === "open" && !openContent(before.contentEnc)) await prisma.question.updateMany({ where: { id: before.id, status: "open" }, data: { contentEnc: sealed() } });
    return;
  }
  try {
    // Only a claim is about one application: a skill's or a form's question is shared, and outlives any of them.
    await prisma.question.create({ data: { key, kind, applicationId: kind === "confirm" ? (question.applicationId ?? null) : null, contentEnc: sealed() } });
  } catch (error) {
    if (!alreadyThere(error)) throw error;
  }
}

/** Open ones that still matter: a claim in an application already sent can't change any more. */
const OPEN = { status: "open", OR: [{ applicationId: null }, { application: { sentAt: null } }] } satisfies Prisma.QuestionWhereInput;

/** undefined: all open ones; a string: that application's "confirm" ones. */
export async function openQuestions(applicationId?: string): Promise<QuestionView[]> {
  const rows = await prisma.question.findMany({
    where: applicationId === undefined ? OPEN : { ...OPEN, applicationId, kind: "confirm" },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { id: true, key: true, kind: true, applicationId: true, contentEnc: true },
  });
  return rows.flatMap(({ id, key, kind: stored, applicationId, contentEnc }) => {
    const kind = QUESTION_KINDS.find((known) => known === stored);
    const content = openContent(contentEnc);
    return kind && content ? [{ id, key, kind, applicationId, text: content.text, why: content.why, data: content.data }] : [];
  });
}

/** The open questions the user can see: one whose words can't be read (another DOSSIER_SECRET) isn't shown, so it isn't counted either. */
export async function countOpenQuestions(): Promise<number> {
  return (await openQuestions()).length;
}

/**
 * A question's key from what it's about, keyed with a secret of its own: a
 * plain hash of a form's words or of a line of a resume would let anyone with
 * the database confirm a guess of them.
 */
export const questionKeyOf = (parts: unknown): string => createHmac("sha256", deriveKey("question-key")).update(JSON.stringify(parts)).digest("hex");

/** "form:<hash>": the same for the same words and options, whatever the form; `company` for a question only about that one. */
export function formQuestionKey(label: string, options: readonly string[], company?: string): string {
  return `form:${questionKeyOf([normalizeExact(label), options.map(normalizeExact), company ? normalizeExact(company) : ""])}`;
}

/** What the user answered to a form's question before. */
export async function rememberedAnswer(key: string): Promise<{ text: string; at: Date } | null> {
  const row = await prisma.question.findUnique({ where: { key }, select: { kind: true, status: true, contentEnc: true, answeredAt: true, updatedAt: true } });
  if (row?.kind !== "form" || row.status !== "answered") return null;
  const text = openContent(row.contentEnc)?.answer.trim();
  return text ? { text, at: row.answeredAt ?? row.updatedAt } : null;
}

/** Keeps an answer for the next form that asks the same; `company` null for any. */
export async function rememberAnswer(input: { label: string; options: readonly string[]; company: string | null; answer: string }): Promise<void> {
  const answer = input.answer.trim();
  if (!answer || !input.label.trim()) return;
  const company = input.company?.trim() || undefined;
  const key = formQuestionKey(input.label, input.options, company);
  const contentEnc = sealContent({ text: input.label, why: "", data: { ...(input.options.length > 0 ? { options: input.options.slice(0, 300) } : {}), ...(company ? { company } : {}) }, answer });
  const data = { status: "answered", level: "text", contentEnc, answeredAt: new Date() };
  await prisma.question.upsert({ where: { key }, create: { key, kind: "form", ...data }, update: data });
}

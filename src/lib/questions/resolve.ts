import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { ApplicationStatus, ChatRole, VersionCause } from "@/generated/prisma/enums";
import { ActionError } from "@/lib/action";
import { checkUnit, guardSources, mentions } from "@/lib/ai/fact-guard";
import { hasQuote } from "@/lib/ai/tasks/review-application";
import { extractedOf, servesAfterEdit, type UnitEdit } from "@/lib/application-data";
import { skillKey } from "@/lib/demand-count";
import { updateDocuments } from "@/lib/document-units";
import { normalizeExact } from "@/lib/form-filler/match";
import { withoutQuote } from "@/lib/preparation/review-edits";
import { applyFormAnswer, restage } from "@/lib/preparation/store";
import { prisma } from "@/lib/prisma";
import { findOrCreateSkill, nextSort } from "@/lib/profile-entries";
import { loadFactTexts, loadProfile } from "@/lib/profile-data";
import { loadProfileSettings, profileIdOr, saveProfileSettings } from "@/lib/profiles";
import { unitName } from "@/lib/unit-text";

import { openContent, sealContent, unitTextHash } from "./store";
import { MAX_FACT, type AnswerLevel, type QuestionData, type QuestionKind } from "./types";

/** As many as the facts screens take (src/lib/fact-actions.ts): a prompt a local model can take. */
const MAX_FACTS = 50;

const LEVELS: Record<QuestionKind, readonly AnswerLevel[]> = {
  skill: ["job", "personal", "poc", "none"],
  confirm: ["yes", "no", "nuance"],
  form: ["text"],
};

const GONE = "That question is no longer there. Reload the page to see what's there now.";

type Answer = { id: string; level: AnswerLevel; text: string; factText: string | null; saveAs: "profile" | "application" | null; addSkill: boolean };
type Row = { id: string; key: string; kind: QuestionKind; applicationId: string | null; factId: string | null; data: QuestionData; text: string; why: string };

/**
 * (Xperia fork) What the user's answer does: a fact in the profile or the
 * application, a safer text in a document, or an answer in every form that
 * waits for it. `factText` is the fact as the user saw it before saving;
 * null saves none.
 */
export async function resolveQuestion(input: Answer): Promise<void> {
  const stored = await prisma.question.findUnique({ where: { id: input.id } });
  const content = openContent(stored?.contentEnc ?? null);
  const kind = (["skill", "confirm", "form"] as const).find((known) => known === stored?.kind);
  // A claim is answered once; a skill or a form's question can be answered again.
  if (!stored || !kind || !content || stored.status === "dismissed" || (kind === "confirm" && stored.status !== "open")) throw new ActionError(GONE);
  if (!LEVELS[kind].includes(input.level)) throw new ActionError("Pick one of the question's own answers.");
  if (input.factText !== null && (!input.factText.trim() || input.factText.length > MAX_FACT)) throw new ActionError(`Keep what Dossier remembers under ${MAX_FACT} characters.`);
  const question: Row = { id: stored.id, key: stored.key, kind, applicationId: stored.applicationId, factId: stored.factId, data: content.data, text: content.text, why: content.why };

  if (kind === "skill") await resolveSkill(question, input);
  else if (kind === "confirm") await resolveClaim(question, input);
  else await resolveForm(question, input);
}

/** Saves the fact, over the one this question became before if it's still there; gives its id. */
async function saveFact(tx: Prisma.TransactionClient, question: Pick<Row, "factId">, text: string, applicationId: string | null): Promise<string> {
  const said = text.trim();
  if (question.factId) {
    const { count } = await tx.fact.updateMany({ where: { id: question.factId, applicationId }, data: { text: said } });
    if (count > 0) return question.factId;
  }
  const same = await tx.fact.findFirst({ where: { applicationId, text: said }, select: { id: true } });
  if (same) return same.id;
  if ((await tx.fact.count({ where: { applicationId } })) >= MAX_FACTS) {
    throw new ActionError(applicationId ? `This application has ${MAX_FACTS} facts already. Remove one you no longer need first.` : `Your profile has ${MAX_FACTS} facts already. Remove one you no longer need first.`);
  }
  return (await tx.fact.create({ data: { applicationId, text: said, sort: await nextSort(tx.fact) }, select: { id: true } })).id;
}

const answered = (level: AnswerLevel) => ({ status: "answered", level, answeredAt: new Date() });

async function resolveSkill(question: Row, { level, factText, addSkill }: Answer): Promise<void> {
  const skill = question.data.skill?.trim();
  if (!skill) throw new ActionError(GONE);
  const profileId = await profileIdOr(question.data.profileId);
  await prisma.$transaction(async (tx) => {
    const factId = factText === null ? question.factId : await saveFact(tx, question, factText, null);
    // "I don't have this" also hides it from what employers ask for (E33-3); any other answer brings it back.
    const { gapsDismissed } = await loadProfileSettings(profileId, tx);
    const rest = gapsDismissed.filter((entry) => entry !== skillKey(skill));
    await saveProfileSettings(profileId, { gapsDismissed: level === "none" ? [...rest, skillKey(skill)] : rest }, tx);
    // What the user said is in the fact: the question keeps only what it was about, so it isn't asked again.
    await tx.question.update({ where: { id: question.id }, data: { ...answered(level), factId, contentEnc: sealContent({ text: question.text, why: question.why, data: question.data, answer: "" }) } });
  });
  if (addSkill && level !== "none") await findOrCreateSkill(profileId, skill);
}

async function resolveForm(question: Row, { level, text, factText, saveAs }: Answer): Promise<void> {
  const said = text.trim();
  if (!said) throw new ActionError("Write the answer first.");
  const options = question.data.options ?? [];
  // In the form's own words: one option, or one a line for a question that takes several.
  const lines = options.length > 0 ? said.split("\n").map((line) => options.find((option) => normalizeExact(option) === normalizeExact(line))) : [said];
  if (lines.some((line) => line === undefined)) throw new ActionError("Pick one of the form's own options.");
  const answer = lines.join("\n");
  await prisma.$transaction(async (tx) => {
    const factId = factText !== null && saveAs === "profile" ? await saveFact(tx, question, factText, null) : question.factId;
    await tx.question.update({ where: { id: question.id }, data: { ...answered(level), factId, contentEnc: sealContent({ text: question.text, why: question.why, data: question.data, answer }) } });
  });
  // Several options go as values too, as a list that takes several is filled.
  for (const applicationId of await applyFormAnswer(question.key, answer, options.length > 0 ? lines.filter((line) => line !== undefined) : undefined)) await restage(applicationId);
}

async function resolveClaim(question: Row, { level, factText, saveAs }: Answer): Promise<void> {
  const { applicationId } = question;
  if (!applicationId) throw new ActionError(GONE);
  if (level === "nuance" && factText === null) throw new ActionError("Write how it really was first.");
  const before = level === "yes" && factText !== null ? await sourcesOf(applicationId) : null;

  // The document first: a "no" that can't be carried out leaves the question open.
  if (level !== "yes") await takeBack(applicationId, question.data);
  else await putIn(applicationId, question.data);
  await prisma.$transaction(async (tx) => {
    const factId = factText === null ? null : await saveFact(tx, { factId: null }, factText, saveAs === "profile" ? null : applicationId);
    // Its words, which quote the document, have served.
    await tx.question.update({ where: { id: question.id }, data: { ...answered(level), factId, contentEnc: null } });
  });
  if (level === "yes") await settle(applicationId, question, before);
  await restage(applicationId);
}

/** What the application's documents may say, with its facts as they are now. */
async function sourcesOf(applicationId: string) {
  const application = await prisma.application.findUniqueOrThrow({ where: { id: applicationId } });
  const [profile, facts] = await Promise.all([loadProfile(application.profileId), loadFactTexts(applicationId)]);
  return guardSources(profile, extractedOf(application), application.postingText, facts);
}

/**
 * Puts the safer text in the document, with its Undo in the chat like any
 * other change. A part changed since the question keeps the change: only the
 * bullet or sentence with the claim comes out.
 */
async function takeBack(applicationId: string, { document, unitId, quote, safeText, textHash }: QuestionData): Promise<void> {
  if (!document || !unitId || !quote) return;
  await updateDocuments(
    applicationId,
    async (documents, tx) => {
      const application = await tx.application.findUniqueOrThrow({ where: { id: applicationId }, select: { status: true, sentAt: true } });
      if (application.sentAt || application.status !== ApplicationStatus.DRAFT) throw new ActionError("This application was already sent, so its documents stay as they were.");
      const unit = documents[document]?.find((entry) => entry.id === unitId);
      // Already gone: the user took it out, or it never went in.
      if (!unit || !hasQuote(unit.text, quote)) return;
      const text = safeText && textHash === unitTextHash(unit.text) ? safeText : withoutQuote(unit.id, unit.text, quote);
      if (!text) throw new ActionError(`Nothing would be left of the ${unitName(unit)} without it. Change that part by hand, then answer again.`);
      if (text === unit.text) return;
      const edit: UnitEdit = { document, unitId, text, previousText: unit.text, ...(unit.unverified?.length ? { previousUnverified: unit.unverified } : {}) };
      const serves = servesAfterEdit(unit, text, undefined);
      if (serves) unit.serves = serves;
      else delete unit.serves;
      unit.text = text;
      // What was to check went with the claim, unless the text still says it.
      const left = unit.unverified?.filter((term) => mentions(text, term) || text.includes(term));
      if (left?.length) unit.unverified = left;
      else delete unit.unverified;
      delete unit.unsupported;
      if (unit.unverified) edit.unverified = unit.unverified;
      await tx.chatMessage.create({ data: { applicationId, role: ChatRole.AI, text: `I took that out of the ${unitName(unit)}, as you said it isn't so.`, edits: [edit] } });
    },
    { version: { cause: VersionCause.REFINED, detail: "Your answer to a question" } },
  );
}

/**
 * After a yes to what the review would write: its text goes in, with its Undo
 * in the chat, unless the part changed since it was asked.
 */
async function putIn(applicationId: string, { document, unitId, proposed, textHash }: QuestionData): Promise<void> {
  if (!document || !unitId || !proposed || !textHash) return;
  await updateDocuments(
    applicationId,
    async (documents, tx) => {
      const application = await tx.application.findUniqueOrThrow({ where: { id: applicationId }, select: { status: true, sentAt: true } });
      if (application.sentAt || application.status !== ApplicationStatus.DRAFT) throw new ActionError("This application was already sent, so its documents stay as they were.");
      const unit = documents[document]?.find((entry) => entry.id === unitId);
      if (!unit || unitTextHash(unit.text) !== textHash || unit.text === proposed) return;
      const edit: UnitEdit = { document, unitId, text: proposed, previousText: unit.text, ...(unit.unverified?.length ? { previousUnverified: unit.unverified } : {}) };
      const serves = servesAfterEdit(unit, proposed, undefined);
      if (serves) unit.serves = serves;
      else delete unit.serves;
      unit.text = proposed;
      // Its other marks stay while it says what they're about; the claim's come off after.
      const left = unit.unverified?.filter((term) => mentions(proposed, term) || proposed.includes(term));
      if (left?.length) unit.unverified = edit.unverified = left;
      else delete unit.unverified;
      delete unit.unsupported;
      await tx.chatMessage.create({ data: { applicationId, role: ChatRole.AI, text: `I put that in the ${unitName(unit)}, as you said it's right.`, edits: [edit] } });
    },
    { version: { cause: VersionCause.REFINED, detail: "Your answer to a question" } },
  );
}

/**
 * After a yes: the claim's marks come off its part, and the other questions
 * about the same thing, in the letter as well as the resume, are answered too.
 */
async function settle(applicationId: string, question: Row, before: Awaited<ReturnType<typeof sourcesOf>> | null): Promise<void> {
  const { document, unitId, quote } = question.data;
  if (document && unitId && quote) {
    await updateDocuments(applicationId, async (documents) => {
      const unit = documents[document]?.find((entry) => entry.id === unitId);
      if (!unit?.unverified) return;
      const said = (term: string) => quote.includes(term) || mentions(quote, term);
      const left = unit.unverified.filter((term) => !said(term));
      if (left.length > 0) unit.unverified = left;
      else delete unit.unverified;
      const unsupported = unit.unsupported?.filter((term) => !said(term));
      if (unsupported?.length) unit.unsupported = unsupported;
      else delete unit.unsupported;
    });
  }
  if (!before) return;
  const after = await sourcesOf(applicationId);
  const others = await prisma.question.findMany({ where: { applicationId, kind: "confirm", status: "open" }, select: { id: true, contentEnc: true } });
  for (const other of others) {
    const data = openContent(other.contentEnc)?.data;
    if (!data?.quote || !data.unitId) continue;
    const open = (sources: typeof after) => {
      const check = checkUnit(data.unitId!, data.quote!, sources);
      return check.unverified.length + (check.qualified?.length ?? 0);
    };
    if (open(before) > 0 && open(after) === 0) await prisma.question.updateMany({ where: { id: other.id, status: "open" }, data: { ...answered("yes"), contentEnc: null } });
  }
}

/** (Xperia fork) "Don't ask me this": its text is deleted, and its key stays, so it isn't asked again. */
export async function dismissQuestion(id: string): Promise<void> {
  const question = await prisma.question.findUnique({ where: { id }, select: { applicationId: true } });
  const { count } = await prisma.question.updateMany({ where: { id, status: "open" }, data: { status: "dismissed", contentEnc: null } });
  if (!question || count === 0) throw new ActionError(GONE);
  if (question.applicationId) await restage(question.applicationId);
}

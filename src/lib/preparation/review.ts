import "server-only";

import { createHash } from "node:crypto";

import { ApplicationStatus, ChatRole, DocumentKind, VersionCause } from "@/generated/prisma/enums";
import { getAiProvider } from "@/lib/ai";
import { checkUnit, guardSources } from "@/lib/ai/fact-guard";
import { checkStyle } from "@/lib/ai/style-check";
import { loadTaskOptions } from "@/lib/ai/task-options";
import { reviewApplication } from "@/lib/ai/tasks";
import { hasQuote, isReviewable, type ReviewOutput } from "@/lib/ai/tasks/review-application";
import { plantedIn, plantedWords } from "@/lib/ai/untrusted";
import { extractedOf, matchSchema, unitsSchema, type Unit, type UnitEdit } from "@/lib/application-data";
import { lineText } from "@/lib/changed-lines";
import { updateDocuments } from "@/lib/document-units";
import { withoutPrivateParts } from "@/lib/letter-frame";
import { prisma } from "@/lib/prisma";
import { loadFactTexts, loadProfile } from "@/lib/profile-data";
import { loadProfileSettings } from "@/lib/profiles";
import { ask, questionKeyOf, sealContent, unitTextHash } from "@/lib/questions/store";
import { questionWords } from "@/lib/questions/words";
import { sectionLayoutSchema, withoutSectionsOff } from "@/lib/resume-sections";
import { loadSettings } from "@/lib/settings-data";
import { unitName } from "@/lib/unit-text";

import { doubtsOf, judgeEdit, type EditVerdict } from "./review-edits";
import { loadPreparation, saveReview } from "./store";

// (Xperia fork) Reviews an application's documents once: safe edits are
// made, with their Undo, claims only the user can confirm become questions,
// and the rest is kept encrypted with its preparation.
//
// "Never invent experience" changes nothing here: a claim the profile doesn't
// show is asked about, never cut, whether it's on or off.

type Edit = ReviewOutput["edits"][number];
type Texts = Record<Edit["document"], Unit[]>;

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

/** The texts the review reads: a new address or phone in the letter's sender changes nothing. */
const hashOf = ({ RESUME, COVER_LETTER }: Texts) => sha256(JSON.stringify([RESUME, withoutPrivateParts(COVER_LETTER)].map((units) => units.map(({ id, text }) => [id, text]))));

/** "A, B and C" */
const listOf = (names: string[]) => (names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/** Which requirements each line serves (E30-4) after an edit line by line; the old lines' stay too, for Undo. */
function carriedServes(unit: Unit, text: string): Unit["serves"] {
  const [before, after] = [unit.text, text].map((value) => value.split("\n").map(lineText).filter(Boolean));
  if (!unit.serves || before.length !== after.length) return unit.serves;
  const added = unit.serves.flatMap((entry) => {
    const line = after[before.indexOf(entry.line)];
    return line && line !== entry.line && !unit.serves!.some((other) => other.line === line) ? [{ line, requirements: entry.requirements }] : [];
  });
  return [...unit.serves, ...added];
}

/** "sent" when it was sent, so it's never touched; "unchanged" when these texts were reviewed already; "nothing" without documents. */
export async function reviewDocuments(applicationId: string, options: { signal: AbortSignal; force?: boolean }): Promise<"reviewed" | "unchanged" | "sent" | "nothing"> {
  const application = await prisma.application.findUnique({ where: { id: applicationId }, include: { documents: { select: { kind: true, units: true } } } });
  if (!application) return "nothing";
  if (application.sentAt || application.status !== ApplicationStatus.DRAFT) return "sent";
  const unitsOf = (kind: DocumentKind): Unit[] => {
    const parsed = unitsSchema.safeParse(application.documents.find((document) => document.kind === kind)?.units);
    return parsed.success ? parsed.data : [];
  };
  const seen: Texts = { RESUME: unitsOf(DocumentKind.RESUME), COVER_LETTER: unitsOf(DocumentKind.COVER_LETTER) };
  if (![...seen.RESUME, ...seen.COVER_LETTER].some((unit) => isReviewable(unit.id) && unit.text.trim())) return "nothing";
  const preparation = await loadPreparation(applicationId);
  if (!options.force && preparation?.review?.textsHash === hashOf(seen)) return "unchanged";

  const [provider, taskOptions, settings, profile, own, facts] = await Promise.all([
    getAiProvider(),
    loadTaskOptions(),
    loadSettings(),
    loadProfile(application.profileId),
    loadProfileSettings(application.profileId),
    loadFactTexts(applicationId),
  ]);
  const extracted = extractedOf(application);
  const match = matchSchema.safeParse(application.match);
  // All of the profile backs a claim, but a section left off the resume isn't one to bring up.
  const sections = sectionLayoutSchema.safeParse(application.sections);
  const sources = guardSources(profile, extracted, application.postingText, facts);
  const flags = [...seen.RESUME, ...seen.COVER_LETTER].flatMap((unit) => {
    if (!isReviewable(unit.id)) return [];
    const check = checkUnit(unit.id, unit.text, sources);
    const terms = [...new Set([...check.unverified, ...(check.qualified ?? [])])];
    return terms.length > 0 ? [{ unitId: unit.id, terms }] : [];
  });
  const { data, promptVersion } = await reviewApplication(
    provider,
    {
      profile: withoutSectionsOff(profile, sections.success ? sections.data : own.resumeSections),
      extracted,
      match: match.success ? match.data : null,
      facts,
      posting: application.postingText,
      resume: seen.RESUME,
      letter: seen.COVER_LETTER,
      flags,
      style: checkStyle(seen.RESUME, seen.COVER_LETTER),
      studyLanguage: settings.studyLanguage,
    },
    // The documents are in this language, so edits are too.
    { ...taskOptions, language: application.language || taskOptions.language, signal: options.signal },
  );
  options.signal.throwIfAborted();

  // What the posting tells AI tools to write never goes in on its own, nor as a suggestion: the review was steered by it.
  const planted = plantedWords(application.postingText);
  const textBefore = (document: Edit["document"], unitId: string) => seen[document].find((unit) => unit.id === unitId)?.text ?? "";
  const steered = (document: Edit["document"], unitId: string, text: string) => plantedIn(text, planted, textBefore(document, unitId)) !== null;
  const confirm = data.confirm.map((doubt) => (steered(doubt.document, doubt.unitId, doubt.safeText) ? { ...doubt, safeText: "" } : doubt));

  // A part with a question stays as it is until it's answered, unless the edit keeps the claim word for word.
  const asked = (edit: Edit) => confirm.some((doubt) => doubt.unitId === edit.unitId && !hasQuote(edit.text, doubt.quote));
  const proposed = data.edits.filter((edit) => !asked(edit) && !steered(edit.document, edit.unitId, edit.text));

  const result = await updateDocuments(
    applicationId,
    async (documents, tx) => {
      const now = await tx.application.findUniqueOrThrow({ where: { id: applicationId }, select: { status: true, sentAt: true } });
      if (now.sentAt || now.status !== ApplicationStatus.DRAFT) return null;
      const current: Texts = { RESUME: documents.RESUME ?? [], COVER_LETTER: documents.COVER_LETTER ?? [] };
      const textSeen = (edit: Edit) => seen[edit.document].find((unit) => unit.id === edit.unitId)?.text;

      const applied: { edit: UnitEdit; name: string; why: string }[] = [];
      let pending = proposed;
      let held: { document: Edit["document"]; unitId: string; verdict: Extract<EditVerdict, { verdict: "ask" }> }[] = [];
      // Again after each that goes in: something moved from one part to another is in both edits, in either order.
      for (let progress = true; progress; ) {
        progress = false;
        held = [];
        const left: Edit[] = [];
        for (const edit of pending) {
          const unit = current[edit.document].find((entry) => entry.id === edit.unitId);
          // Changed by the user while this was being written: theirs stays.
          if (!unit || unit.text !== textSeen(edit)) continue;
          const others = [...current.RESUME, ...current.COVER_LETTER].filter((entry) => entry !== unit && isReviewable(entry.id)).map((entry) => entry.text).join("\n");
          const verdict = judgeEdit({ unit, text: edit.text, others, sources });
          if (verdict.verdict !== "apply") {
            left.push(edit);
            if (verdict.verdict === "ask") held.push({ document: edit.document, unitId: edit.unitId, verdict });
            continue;
          }
          // Strict mode's marks (E6-6) follow the new text; without it there are none.
          const unverified = taskOptions.strict ? checkUnit(unit.id, edit.text, sources).unverified : [];
          applied.push({
            edit: {
              document: edit.document,
              unitId: unit.id,
              text: edit.text,
              previousText: unit.text,
              ...(unverified.length > 0 ? { unverified } : {}),
              ...(unit.unverified?.length ? { previousUnverified: unit.unverified } : {}),
            },
            name: unitName(unit),
            why: edit.why,
          });
          const serves = carriedServes(unit, edit.text);
          if (serves) unit.serves = serves;
          unit.text = edit.text;
          if (unverified.length > 0) unit.unverified = unverified;
          else delete unit.unverified;
          delete unit.unsupported;
          progress = true;
        }
        pending = left;
      }
      // What this review read, with its own edits: a part the user changed meanwhile wasn't read, so it doesn't count as reviewed.
      const reviewed: Texts = {
        RESUME: seen.RESUME.map((unit) => ({ ...unit, text: applied.findLast(({ edit }) => edit.document === "RESUME" && edit.unitId === unit.id)?.edit.text ?? unit.text })),
        COVER_LETTER: seen.COVER_LETTER.map((unit) => ({ ...unit, text: applied.findLast(({ edit }) => edit.document === "COVER_LETTER" && edit.unitId === unit.id)?.edit.text ?? unit.text })),
      };

      if (applied.length > 0) {
        await tx.chatMessage.create({
          data: {
            applicationId,
            role: ChatRole.AI,
            text: [`I reviewed this before you validate it, and changed the ${listOf(applied.map(({ name }) => name))}.`, ...applied.filter(({ why }) => why).map(({ name, why }) => `- ${name}: ${why}`)].join("\n"),
            // What Undo in the chat puts back (APP-8).
            edits: applied.map((entry) => entry.edit),
            writtenWith: promptVersion,
          },
        });
      }
      return { texts: current, reviewed, changed: applied.length, held };
    },
    { version: { cause: VersionCause.REFINED, detail: "Dossier's review" } },
  );
  if (!result) return "sent";

  const { texts } = result;
  const doubts = doubtsOf({
    documents: [
      { document: "RESUME", units: texts.RESUME },
      { document: "COVER_LETTER", units: texts.COVER_LETTER },
    ],
    confirm,
    held: result.held,
    sources,
    profile,
    words: questionWords(settings.studyLanguage),
    // What the resume or the letter already says of it, from before the review, is the user's to keep.
    planted,
  });
  for (const { document, unitId, quote, question, why, safeText, proposed } of doubts) {
    const unit = texts[document].find((entry) => entry.id === unitId);
    if (!unit) continue;
    // By what's in doubt rather than its wording, so another review doesn't ask it again in other words.
    const check = checkUnit(unitId, quote, sources);
    const terms = [...new Set([...check.unverified, ...(check.qualified ?? [])])].map((term) => term.toLowerCase()).sort();
    const doubt = {
      key: `confirm:${applicationId}:${questionKeyOf([unitId, terms.length > 0 ? terms : lineText(quote).toLowerCase()])}`,
      kind: "confirm" as const,
      applicationId,
      text: question,
      why,
      data: { document, unitId, quote, ...(safeText === null ? {} : { safeText }), ...(proposed ? { proposed } : {}), textHash: unitTextHash(unit.text) },
    };
    // A claim the user said isn't so, back in the document (written again, say): asked anew, never left in unseen.
    // A suggestion they turned down isn't in it, so it isn't asked again.
    if (!proposed) {
      await prisma.question.updateMany({
        where: { key: doubt.key, status: "answered", level: { in: ["no", "nuance"] } },
        data: { status: "open", level: "", answeredAt: null, factId: null, contentEnc: sealContent({ text: question, why, data: doubt.data, answer: "" }) },
      });
    }
    await ask(doubt);
  }

  const has = (unitId: string | null) => unitId !== null && [...texts.RESUME, ...texts.COVER_LETTER].some((unit) => unit.id === unitId);
  await saveReview(
    applicationId,
    {
      at: new Date().toISOString(),
      textsHash: hashOf(result.reviewed),
      summary: data.summary,
      changed: result.changed,
      hardQuestions: data.hardQuestions,
      missed: data.missed.map((entry) => (has(entry.unitId) ? entry : { ...entry, unitId: null })),
    },
    promptVersion,
  );
  return "reviewed";
}

import { checkUnit, lostFacts, mentions, type FactCheck, type FactSources } from "@/lib/ai/fact-guard";
import { plantedIn } from "@/lib/ai/untrusted";
import { CLICHES } from "@/lib/ai/tasks/prompt-parts";
import { hasQuote, isReviewable, plainWords, type ReviewOutput } from "@/lib/ai/tasks/review-application";
import { ownText } from "@/lib/ai/tasks/tailor-resume";
import type { Unit } from "@/lib/application-data";
import type { ProfileData } from "@/lib/profile";
import type { QuestionWords } from "@/lib/questions/words";
import { isBulletUnit } from "@/lib/unit-text";

// (Xperia fork) What the review may do to a document on its own, held in
// code. It may say things better, and put right what contradicts the user's
// own facts. It may not add a fact, drop one, or take weight off what they
// did: whatever the profile doesn't show becomes a question, as only the
// user knows whether it's true.

type Document = ReviewOutput["edits"][number]["document"];
/** A claim for the user to confirm; `safeText` null when the part would be left without words; `proposed` the part with a claim the review would add. */
type Doubt = { document: Document; unitId: string; quote: string; question: string; why: string; safeText: string | null; proposed?: string };
export type EditVerdict =
  | { verdict: "apply" }
  /** It drops a true fact or waters one down: left as it was. */
  | { verdict: "leave" }
  /** It adds or drops something only the user knows about; `proposed` is the edit, for when they say it's right. */
  | { verdict: "ask"; about: "added" | "removed"; terms: string[]; quote: string; safeText: string; proposed?: string };

const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const same = (a: string, b: string) => fold(a) === fold(b);

/** A part's bullets or sentences: what a claim is taken out by. */
const piecesOf = (unitId: string, text: string): string[] => (isBulletUnit(unitId) ? text.split("\n") : text.split(/(?<=[.!?])\s+|\n+/)).map((piece) => piece.trim()).filter(Boolean);

/** What's claimed against the user's own limits. */
const againstLimits = (check: FactCheck, sources: FactSources): string[] => {
  const never = (sources.limits ?? []).filter((limit) => limit.kind === "never").flatMap((limit) => limit.terms);
  return [...check.unsupported.filter((term) => never.some((name) => same(name, term))), ...(check.qualified ?? [])];
};
const flagged = (check: FactCheck): string[] => [...check.unverified, ...(check.qualified ?? [])];
const without = (terms: readonly string[], others: readonly string[]) => terms.filter((term) => !others.some((other) => same(other, term)));

/** Words that take weight off what someone did. */
const SOFTER =
  /(?<![\p{L}])(?:help(?:ed|ing)?|assist(?:ed|ing)?|support(?:ed|ing)?|participat(?:ed|ing)|took part|contribut(?:ed|ing)|collaborat(?:ed|ing)|involved|exposure|familiar(?:ity)?|basic|basics|some experience|ayud(?:e|ando|ado)|apoy(?:e|ando|ado)|particip(?:e|ando|ado)|colabor(?:e|ando|ado)|contribui(?:do)?|contribuyendo|familiarizad[oa]|nociones|basic[oa]s?|algo de experiencia)(?![\p{L}])/gu;
const softer = (before: string, after: string) => (fold(after).match(SOFTER)?.length ?? 0) > (fold(before).match(SOFTER)?.length ?? 0);

/** Words that say little of what a sentence claims. */
const LIGHT = new Set(
  "about also been being could every from have into more most much other over same some such than that their them then there these they this those very well were what when where which while will with within would your también tambien como con cual cuando desde donde ellos entre esta este esto estos hasta para pero porque puede sobre sus todo todos una unos".split(" "),
);
const CLICHE_WORDS = new Set(CLICHES.flatMap((cliche) => plainWords(cliche).trim().split(" ")));
/** Words cut to their start, so "designed" and "design" are one. */
const stemsOf = (text: string) => new Set(plainWords(text).trim().split(" ").filter((word) => word.length > 3 && !LIGHT.has(word) && !CLICHE_WORDS.has(word)).map((word) => word.slice(0, 5)));
const share = (of: ReadonlySet<string>, among: ReadonlySet<string>) => (of.size === 0 ? 1 : [...of].filter((stem) => among.has(stem)).length / of.size);

/** Something done, in the first person: what a letter's sentence claims, as opposed to what it wishes for. */
const DID = /(?<![\p{L}])(?:i(?:['’]ve| have)? \p{L}+(?:ed|led|uilt|an|ote|ade)|(?:he|hemos|habia) \p{L}+(?:ado|ido|cho|to))(?![\p{L}])|\p{L}{3,}[éí](?![\p{L}])/iu;

/** The pieces of `before` that `after` (and the rest of the documents) no longer says, in whatever words. */
function droppedPieces(unitId: string, before: string, after: string, others: string): string[] {
  const left = stemsOf(`${after}\n${others}`);
  return piecesOf(unitId, before).filter((piece) => {
    const stems = stemsOf(piece);
    // Too short to tell, and a letter's courtesies are nobody's facts.
    if (stems.size < 4 || (unitId.startsWith("paragraph:") && !DID.test(piece))) return false;
    return share(stems, left) < 1 / 3;
  });
}

/**
 * Whether an edit may go in. `others` is what the rest of the documents say:
 * a true fact may leave this part when it's still said there, but a claim the
 * profile doesn't show never leaves one without the user's word.
 */
export function judgeEdit({ unit, text, others, sources }: { unit: Pick<Unit, "id" | "text">; text: string; others: string; sources: FactSources }): EditVerdict {
  const before = checkUnit(unit.id, unit.text, sources);
  const after = checkUnit(unit.id, text, sources);
  const wrongBefore = againstLimits(before, sources);
  const wrongAfter = againstLimits(after, sources);
  if (without(wrongAfter, wrongBefore).length > 0) return { verdict: "leave" };

  const pieceWith = (source: string, terms: readonly string[]) => piecesOf(unit.id, source).find((piece) => terms.some((term) => fold(piece).includes(fold(term)) || mentions(piece, term))) ?? source;
  const added = without(flagged(after), flagged(before));
  if (added.length > 0) return { verdict: "ask", about: "added", terms: added, quote: pieceWith(text, added), safeText: unit.text, proposed: text };

  // Putting right what their own facts contradict may take words out, and say it with less weight.
  const fixed = without(wrongBefore, wrongAfter);
  if (fixed.length === 0 && softer(unit.text, text)) return { verdict: "leave" };

  const gone = without(lostFacts(unit.text, text, sources), fixed);
  const unknown = gone.filter((term) => flagged(before).some((flag) => same(flag, term)));
  if (unknown.length > 0) return { verdict: "ask", about: "removed", terms: unknown, quote: pieceWith(unit.text, unknown), safeText: text };
  if (without(lostFacts(unit.text, `${text}\n${others}`, sources), fixed).length > 0) return { verdict: "leave" };

  const dropped = droppedPieces(unit.id, unit.text, text, others).filter((piece) => !fixed.some((term) => mentions(piece, term)));
  if (dropped.length === 0) return { verdict: "apply" };
  // Mostly the profile's own words: true, so it stays. Otherwise, or in another language, it's the user's to say.
  const known = stemsOf(sources.raw);
  const doubtful = dropped.find((piece) => share(stemsOf(piece), known) < 0.6);
  return doubtful ? { verdict: "ask", about: "removed", terms: [], quote: doubtful, safeText: text } : { verdict: "leave" };
}

/** A part without the bullets or sentences that say `quote`; null when nothing is left of it, or it isn't there. */
export function withoutQuote(unitId: string, text: string, quote: string): string | null {
  const pieces = piecesOf(unitId, text);
  const kept = pieces.filter((piece) => !hasQuote(piece, quote) && !hasQuote(quote, piece));
  if (kept.length === 0 || kept.length === pieces.length) return null;
  if (isBulletUnit(unitId)) return kept.join("\n");
  // Its own line breaks stay where they were.
  return text
    .split("\n")
    .map((line) => line.split(/(?<=[.!?])\s+/).filter((piece) => kept.includes(piece.trim())).join(" "))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * The part for when the user says no: the review's own, when all it does is
 * take the claim out; else without the claim's bullet or sentence, or in the
 * profile's words when it has no other.
 */
export function safeTextFor({ unit, quote, proposed, sources, profile }: { unit: Pick<Unit, "id" | "text">; quote: string; proposed: string; sources: FactSources; profile: ProfileData }): string | null {
  const cut = withoutQuote(unit.id, unit.text, quote);
  const text = proposed.trim();
  if (text && text !== unit.text && !hasQuote(text, quote)) {
    const added = without(flagged(checkUnit(unit.id, text, sources)), flagged(checkUnit(unit.id, unit.text, sources)));
    const lost = lostFacts(unit.text, text, sources);
    // Only what its own bullet or sentence said may go with the claim.
    const mayGo = cut === null ? lost : lostFacts(unit.text, cut, sources);
    if (added.length === 0 && without(lost, mayGo).length === 0) return text;
  }
  if (cut) return cut;
  const own = ownText(unit.id, profile) || (unit.id === "headline" ? profile.basics.headline.trim() : "");
  return own && own !== unit.text && !hasQuote(own, quote) ? own : null;
}

/** At most this many questions about one application: the ones the review asks, then what only code found. */
const MAX_DOUBTS = 10;

/**
 * Everything to ask the user about these documents: what the review asks,
 * what its edits would have added or dropped (`held`), and what the fact guard
 * found that neither of them settled: a claim the posting asks for and the
 * profile doesn't show, one without its nuance, or a figure from nowhere.
 * Other names it can't find are the review's to judge. (Xperia fork) First of
 * all, a part that says what the posting tells AI tools to write (`planted`,
 * plantedWords): the writer may have been steered by it.
 */
export function doubtsOf({ documents, confirm, held, sources, profile, words, planted = [] }: {
  documents: readonly { document: Document; units: readonly Unit[] }[];
  confirm: ReviewOutput["confirm"];
  held: readonly { document: Document; unitId: string; verdict: Extract<EditVerdict, { verdict: "ask" }> }[];
  sources: FactSources;
  profile: ProfileData;
  words: QuestionWords;
  planted?: readonly string[];
}): Doubt[] {
  const unitOf = (document: Document, unitId: string) => documents.find((entry) => entry.document === document)?.units.find((unit) => unit.id === unitId);
  const doubts: Doubt[] = [];
  const asks = (unitId: string, piece: string) => doubts.some((doubt) => doubt.unitId === unitId && (hasQuote(doubt.quote, piece) || hasQuote(piece, doubt.quote)));
  for (const { document, units } of documents) {
    for (const unit of units) {
      if (!isReviewable(unit.id)) continue;
      for (const piece of piecesOf(unit.id, unit.text)) {
        const said = plantedIn(piece, planted);
        if (said === null || asks(unit.id, piece)) continue;
        const safe = safeTextFor({ unit, quote: piece, proposed: "", sources, profile });
        // Saying no never leaves the word in.
        doubts.push({ document, unitId: unit.id, quote: piece, question: words.claim(piece), why: words.planted(said), safeText: safe !== null && plantedIn(safe, planted) === null ? safe : null });
      }
    }
  }
  for (const { document, unitId, quote, question, why, safeText } of confirm) {
    const unit = unitOf(document, unitId);
    if (unit && hasQuote(unit.text, quote) && !asks(unitId, quote)) doubts.push({ document, unitId, quote, question, why, safeText: safeTextFor({ unit, quote, proposed: safeText, sources, profile }) });
  }
  for (const { document, unitId, verdict } of held) {
    const unit = unitOf(document, unitId);
    if (!unit || asks(unitId, verdict.quote)) continue;
    if (verdict.about === "added") {
      // It never went in: saying no leaves the part as it is.
      if (!hasQuote(unit.text, verdict.quote)) doubts.push({ document, unitId, quote: verdict.quote, question: words.suggested(verdict.quote), why: words.suggestedWhy(verdict.terms), safeText: unit.text, ...(verdict.proposed ? { proposed: verdict.proposed } : {}) });
    } else if (hasQuote(unit.text, verdict.quote)) {
      doubts.push({ document, unitId, quote: verdict.quote, question: words.claim(verdict.quote), why: words.removed(verdict.terms), safeText: safeTextFor({ unit, quote: verdict.quote, proposed: verdict.safeText, sources, profile }) });
    }
  }
  for (const { document, units } of documents) {
    for (const unit of units) {
      if (!isReviewable(unit.id)) continue;
      const pieces = piecesOf(unit.id, unit.text);
      const check = checkUnit(unit.id, unit.text, sources);
      const firm = [...new Set([...check.unsupported, ...(check.qualified ?? []), ...check.unverified.filter((term) => /\d/.test(term))])];
      for (const piece of pieces) {
        const terms = firm.filter((term) => (/^[\d.,%\s]+[km]?%?$/i.test(term) ? piece.includes(term) : mentions(piece, term) || fold(piece).includes(fold(term))));
        if (terms.length === 0 || asks(unit.id, piece)) continue;
        const limit = (sources.limits ?? []).find((entry) => entry.terms.some((name) => terms.some((term) => same(name, term))));
        doubts.push({
          document,
          unitId: unit.id,
          quote: piece,
          question: words.claim(piece),
          why: limit ? words.withoutNuance(limit.sentence) : words.notInProfile(terms),
          safeText: safeTextFor({ unit, quote: piece, proposed: "", sources, profile }),
        });
      }
    }
  }
  return doubts.slice(0, MAX_DOUBTS);
}

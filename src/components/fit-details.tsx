import type { ReactNode } from "react";

import { AI_INSTRUCTIONS_WARNING } from "@/lib/ai/untrusted";
import type { PostingFit } from "@/lib/fit";
import { coverageOf, fitWords, withoutPoints } from "@/lib/posting-coverage";
import { FACTORS, type Breakdown, type FactorLine, type FitContext } from "@/lib/scoring/factors";
import { gapsOf, oddsOf, spell, VERIFY_FROM_ODDS, type Odds } from "@/lib/scoring/options";
import { yearsInLine } from "@/lib/scoring/years";

import { GapAnswers } from "./gap-answer";
import { PreviewReasons } from "./listing";
import { ScoreRing } from "./score-ring";

const MAX_GAPS = 6;
/** Languages aren't "used in a project": they go in the profile with their level. */
const LANGUAGE = /^(?:english|ingl[ée]s|spanish|espa[ñn]ol|castellano|german|alem[áa]n|french|franc[ée]s|italian|italiano|portuguese|portugu[ée]s|dutch|neerland[ée]s|catalan|catal[áa]n?|basque|euskera|galician|gallego|chinese|chino|arabic|[áa]rabe)$/iu;

/** A step above the level, or a place that takes a stretch, gets half its points and isn't in its favour. */
const inFavour = ({ factor, points, max }: FactorLine, context: FitContext | undefined) =>
  context && (factor === "seniority" || factor === "location") ? context[factor] === "fits" : points >= max / 2;

/**
 * (Xperia fork) What a years line the profile doesn't cover says: its figures,
 * or, when the AI found no evidence, the months of relevant work there are:
 * enough of them, it's the rest of the line the profile doesn't show.
 */
function yearsLine({ text, evidence }: { text: string; evidence: string | null }, context: FitContext | undefined): string {
  if (evidence) return `Years: “${text}”. You show ${evidence}.`;
  const months = context?.relevantMonths ?? null;
  if (months === null) return `Years: “${text}”`;
  const asked = yearsInLine(text);
  const enough = asked !== null && months >= asked * 12;
  return `Years: “${text}”. You show ${spell(months)} of relevant work${enough ? ": enough years, but your profile doesn't show the rest of it" : ""}.`;
}

/** What the odds don't know for sure, in words; null when there's nothing to say. */
function doubts(breakdown: Breakdown, odds: Odds): string | null {
  if (!breakdown.context) return "Scored before its level and years counted towards the odds. Score it again to count them.";
  const said = [
    breakdown.context.relevantGuessed && breakdown.context.relevantMonths !== null ? "Years estimated from your job titles" : "",
    odds.score >= VERIFY_FROM_ODDS && breakdown.verified !== true ? "Not double-checked" : "",
  ].filter(Boolean);
  return said.length > 0 ? `${said.join(" · ")}.` : null;
}

/**
 * How a posting fits one profile (#208, E25-6, E32-2): the requirements it
 * covers as a ring with words, then each part of the fit as a reason, ✓ in
 * its favour or – against, and what held it back. Never a number out of 100
 * (U1). A score without a breakdown shows its reasons and red flags; `older`
 * says it's from before the breakdown existed. (Xperia fork) With the odds,
 * 1 to 10, before the words, the verdict and what held them down, then what
 * to know about the posting, and what the profile doesn't mention, to answer.
 */
export function FitDetails({ fit, older = false, note }: { fit: PostingFit & { /** For adding a skill to it. */ profileId?: string }; older?: boolean; /** Under the words: "Scored against Product design · Score again". */ note?: ReactNode }) {
  const coverage = coverageOf(fit);
  const { breakdown } = fit;
  const odds = oddsOf(breakdown);
  const gaps = breakdown && odds ? gapsOf(breakdown) : { years: [], unknown: [] };
  const warnings = breakdown?.warnings ?? [];
  const doubt = breakdown && odds ? doubts(breakdown, odds) : null;
  const reasons = breakdown
    ? [
        // Instructions for AI tools hidden in the posting (Xperia): first, since they say something about the employer.
        ...(breakdown.aiInstructions?.length ? [{ text: `${AI_INSTRUCTIONS_WARNING} “${breakdown.aiInstructions[0]}”`, good: false }] : []),
        ...warnings.map(({ text, quote }) => ({ text: quote ? `${text} “${quote}”` : text, good: false })),
        ...gaps.years.map((line) => ({ text: yearsLine(line, breakdown.context), good: false })),
        ...breakdown.factors
          .filter((line) => line.max > 0 && line.reason.trim())
          .map((line) => ({ text: `${FACTORS.find((factor) => factor.id === line.factor)!.label}: ${line.reason}`, good: inFavour(line, breakdown.context) })),
        // The pay warning says it with figures.
        ...(breakdown.salary && !warnings.some((warning) => warning.code === "salary-below") ? [{ text: `Salary: ${breakdown.salary.reason}`, good: breakdown.salary.fit === "fits" }] : []),
        // The cap holds the 0–100 score down, not the odds, which say what does.
        ...(breakdown.cap && !odds ? [{ text: breakdown.cap.reason, good: false }] : []),
      ]
    : [...fit.reasons.map((reason) => ({ text: withoutPoints(reason), good: true })), ...fit.redFlags.map((flag) => ({ text: withoutPoints(flag), good: false }))];
  return (
    <div className="flex flex-col gap-3.5">
      <div className="flex items-center gap-3.5">
        <ScoreRing hit={coverage.hit} total={coverage.total} size="lg" />
        <div className="flex min-w-0 flex-col gap-0.5">
          <p className="text-[15px] font-medium text-ink tabular-nums">
            {odds && `${odds.score}/10 · `}
            {fitWords(coverage, odds?.score)}
          </p>
          <p className="text-meta text-muted">
            {coverage.total > 0 ? `${coverage.hit} of ${coverage.total} requirements covered` : "The posting lists none to check"}
            {note && <> · {note}</>}
          </p>
        </div>
      </div>
      {breakdown?.verdict && <p className="text-sm text-ink">{breakdown.verdict}</p>}
      {odds?.ceiling && <p className="text-sm text-ink">Held down by: {odds.ceiling.reason}</p>}
      {reasons.length > 0 && <PreviewReasons reasons={reasons} />}
      {gaps.unknown.length > 0 && <GapAnswers gaps={gaps.unknown.slice(0, MAX_GAPS).map(({ text, skill }) => ({ text, skill: skill && !LANGUAGE.test(skill) ? skill : null }))} profileId={fit.profileId ?? null} />}
      {gaps.unknown.length > MAX_GAPS && <p className="text-meta text-muted">And {gaps.unknown.length - MAX_GAPS} more.</p>}
      {breakdown?.lowered && breakdown.lowered.length > 0 && (
        <details>
          <summary className="cursor-pointer text-meta text-muted hover:text-ink">
            {breakdown.lowered.length === 1 ? "1 requirement" : `${breakdown.lowered.length} requirements`} counted for less on a second look
          </summary>
          <ul className="mt-2 flex flex-col gap-1.5 text-meta text-muted">
            {breakdown.lowered.map(({ text, to, why }) => (
              <li key={text}>
                <span className="text-ink">{text}</span>: {to === "missing" ? "not shown" : "partly shown"}. {why}
              </li>
            ))}
          </ul>
        </details>
      )}
      {doubt && <p className="text-meta text-muted">{doubt}</p>}
      {older && <p className="text-meta text-muted">An older score, from before scores showed how they add up. Score it again to see that.</p>}
    </div>
  );
}

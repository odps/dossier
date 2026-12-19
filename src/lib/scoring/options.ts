import type { Breakdown, FactorLine, FitContext, RequirementAnswer } from "./factors";
import { requiredYears, shortOfYears, yearsInLine } from "./years";

// (Xperia fork) The odds: the user's real chances with a posting, 1 to 10,
// from a score's breakdown. Worked out when it's read, so scores from before
// get one too, with no AI. Dossier's own rule is to show no number for a
// posting (U1); this one is the fork's decision.
//
// Every figure below comes from 66 postings of one person, each with a 1–10
// judged by hand (options.test.ts keeps them, as numbers only). They told the
// good ones apart far better by the factors' points without the caps than by
// the share of requirements covered. Measure again before changing them.

/** Points out of 100, without caps, and the odds they give; a straight line between two. */
const CURVE = [[35, 1], [50, 2], [58, 2.6], [66, 3.6], [70, 5], [76, 6], [84, 6.8], [93, 8], [100, 10]] as const;

/** The most the odds can be when one of these holds, whatever the points. */
const CEILINGS = { location: 1, farLevel: 3, above: 5, yearsFarShort: 4, yearsShort: 5 } as const;
/** How many years short of what the must-haves ask for; under two and a half, postings often take less than they ask for. */
const YEARS_SHORT = { far: 3.5, some: 2.5 } as const;
const MAX_GAPS = 4;
/** From these odds on a posting is worth a second look (verify-fit). */
export const VERIFY_FROM_ODDS = 5;

/** `ceiling` is what held it down, with why; `gaps` the must-haves that aren't in the profile (gapsOf); `askedYears` the most years the must-haves ask for. */
export type Odds = { score: number; ceiling: { at: number; reason: string } | null; gaps: string[]; askedYears: number | null };

/**
 * The must-haves the profile doesn't show at all. Those about years, once
 * its relevant months are known, are too few years; the rest are only not in
 * the profile, which doesn't mean the user can't do them: "3 years with
 * Kubernetes" the profile doesn't mention is Kubernetes, not years.
 */
export function gapsOf({ requirements, context }: Breakdown): { years: RequirementAnswer[]; unknown: RequirementAnswer[] } {
  const missing = requirements.filter((requirement) => requirement.mustHave && !requirement.covered && requirement.partial !== true);
  const aboutYears = ({ text, evidence, skill }: RequirementAnswer) =>
    context != null && context.relevantMonths !== null && yearsInLine(text) !== null && (shortOfYears(evidence) || !skill);
  return { years: missing.filter(aboutYears), unknown: missing.filter((requirement) => !aboutYears(requirement)) };
}

/** The odds' points for a share, before any ceiling. */
function onCurve(share: number): number {
  const above = CURVE.findIndex(([points]) => share <= points);
  if (above === 0) return CURVE[0][1];
  if (above === -1) return CURVE.at(-1)![1];
  const [[fromShare, from], [toShare, to]] = [CURVE[above - 1], CURVE[above]];
  return from + ((share - fromShare) / (toShare - fromShare)) * (to - from);
}

/** "17 months", "1 year", "3.5 years" */
export const spell = (months: number) => (months < 24 && months !== 12 ? `${months} ${months === 1 ? "month" : "months"}` : `${Math.round((months / 12) * 10) / 10} ${months === 12 ? "year" : "years"}`);

/** The lowest ceiling that holds, or null. `unmetYears` is the most asked for by must-haves the profile doesn't fully show. */
function ceilingFor(context: FitContext, unmetYears: number | null): { at: number; reason: string } | null {
  const ceilings: { at: number; reason: string }[] = [];
  if (context.location === "cannot") ceilings.push({ at: CEILINGS.location, reason: "The job is somewhere this profile can't work." });
  if (context.seniority === "far-above") ceilings.push({ at: CEILINGS.farLevel, reason: "The role is far above the levels this profile is for." });
  if (context.seniority === "far-below") ceilings.push({ at: CEILINGS.farLevel, reason: "The role is far below the levels this profile is for." });
  if (context.relevantMonths !== null && unmetYears !== null) {
    const short = unmetYears - context.relevantMonths / 12;
    const reason = `It asks for ${unmetYears} years; you have ${spell(context.relevantMonths)} in this kind of work.`;
    if (short >= YEARS_SHORT.far) ceilings.push({ at: CEILINGS.yearsFarShort, reason });
    else if (short >= YEARS_SHORT.some) ceilings.push({ at: CEILINGS.yearsShort, reason });
  }
  if (context.seniority === "above") ceilings.push({ at: CEILINGS.above, reason: "The role is a step above the levels this profile is for." });
  return ceilings.reduce<{ at: number; reason: string } | null>((lowest, ceiling) => (lowest === null || ceiling.at < lowest.at ? ceiling : lowest), null);
}

/** The cap addUp puts on a posting that says too little: only it holds a score to 60. */
const THIN_CAP = 60;

/**
 * What a score from before `context` still says for sure, by its points: no
 * points for location is a place the profile can't work, none for seniority a
 * level far off either way. A step above and one below score the same, so
 * they can't be told apart.
 */
function ceilingBefore({ factors }: Breakdown): { at: number; reason: string } | null {
  const none = (id: FactorLine["factor"]) => factors.some(({ factor, points, max }) => factor === id && max > 0 && points === 0);
  if (none("location")) return { at: CEILINGS.location, reason: "The job is somewhere this profile can't work." };
  if (none("seniority")) return { at: CEILINGS.farLevel, reason: "The role is far from the levels this profile is for." };
  return null;
}

/**
 * The odds a breakdown gives, or null when they can't be judged: no
 * requirements, or too thin a posting. A score from before `context` has only
 * the ceilings its points still show. The ceiling is named only when it
 * lowered them.
 */
export function oddsOf(breakdown: Breakdown | null | undefined): Odds | null {
  if (!breakdown || breakdown.requirements.length === 0 || breakdown.context?.thin) return null;
  if (!breakdown.context && breakdown.cap?.at === THIN_CAP) return null;
  const max = breakdown.factors.reduce((sum, factor) => sum + factor.max, 0);
  if (max === 0) return null;
  const free = onCurve((breakdown.factors.reduce((sum, factor) => sum + factor.points, 0) / max) * 100);
  const musts = breakdown.requirements.filter((requirement) => requirement.mustHave);
  // Years a must-have asks for and the profile does show, such as a skill's own, aren't missing.
  const unmetYears = requiredYears(musts.filter((requirement) => !requirement.covered).map((requirement) => requirement.text));
  const ceiling = breakdown.context ? ceilingFor(breakdown.context, unmetYears) : ceilingBefore(breakdown);
  const rounded = Math.max(1, Math.round(free));
  return {
    score: ceiling ? Math.min(rounded, ceiling.at) : rounded,
    ceiling: ceiling && rounded > ceiling.at ? ceiling : null,
    gaps: gapsOf(breakdown).unknown.slice(0, MAX_GAPS).map((requirement) => requirement.text),
    askedYears: requiredYears(musts.map((requirement) => requirement.text)),
  };
}

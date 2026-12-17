import "server-only";

import { AiError } from "@/lib/ai/errors";
import { getAiProvider, type AIProvider } from "@/lib/ai";
import { isAiConfigured } from "@/lib/ai/config";
import { loadTaskOptions } from "@/lib/ai/task-options";
import { lowerChecked, verifyFit } from "@/lib/ai/tasks/verify-fit";
import { aiInstructions } from "@/lib/ai/untrusted";
import { fitFromAnswers, type FitExtra, type PostingFit } from "@/lib/fit";
import { logServerError } from "@/lib/log";
import { experienceMonths } from "@/lib/profile";
import { loadSettings } from "@/lib/settings-data";

import { loadScoringConfig, type ScoringConfig } from "./config";
import type { FactorAnswers } from "./factors";
import { SCORING_MODELS } from "./models";
import { oddsOf, VERIFY_FROM_ODDS } from "./options";
import { scoringState, type ScoringPosting, type ScoringProfile } from "./questions";
import type { Scorer } from "./scorers";
import { postingWarnings } from "./warnings";
import { withYears } from "./years";

export { loadScoringProfile } from "./profile";

// Scoring a posting against a profile (#208, #274, E25): the scoring model
// Settings → Scoring chose answers the engine's questions, and Dossier adds
// the answers up with the weights and caps (factors.ts). Positions' Score,
// New application's score and the job agent all come here.

/** Scores one posting against one profile; `scoredWith` is kept with the score (PostingScore). */
export type PostingScorer = (posting: ScoringPosting, profile: ScoringProfile, signal: AbortSignal) => Promise<{ data: PostingFit; scoredWith: string }>;

/** Why postings can't be scored, in words, or null when the chosen scoring model is set up. */
export async function scoringProblem(config?: ScoringConfig): Promise<string | null> {
  const settled = config ?? (await loadScoringConfig());
  return SCORING_MODELS[settled.scorer].problem(settled);
}

/**
 * (Xperia fork) A scoring model's answers as a fit, whichever model gave
 * them, Claude in a chat included: the years judged in code by what the
 * profile has, then added up, with what the odds need and what to know about
 * the posting beside it.
 */
export function fitOf(answers: FactorAnswers, posting: ScoringPosting, profile: ScoringProfile, now = new Date()): { fit: PostingFit; answers: FactorAnswers } {
  const { data, relevant } = profile;
  const months = relevant?.months ?? null;
  const skillYears = new Map(data.skills.flatMap((skill) => (skill.years ? [[skill.name, skill.years] as const] : [])));
  const judged = withYears(answers, { relevantMonths: months, skillYears });
  const extra: FitExtra = {
    context: {
      seniority: judged.seniority.fit,
      location: judged.location.fit,
      thin: judged.thin,
      relevantMonths: months,
      relevantGuessed: relevant?.guessed ?? false,
      paidMonths: experienceMonths(data, now),
    },
    warnings: postingWarnings(posting, { salaryMin: data.preferences?.salaryExpectationMin ?? null, currency: data.preferences?.salaryCurrency ?? "", now }),
  };
  return { fit: withExtra(judged, posting, extra), answers: judged };
}

/** Added up, with the instructions for AI tools hidden in the posting (Xperia): found in code, whichever model scored it. */
const withExtra = (answers: FactorAnswers, posting: ScoringPosting, extra: FitExtra) => fitFromAnswers(answers, { aiInstructions: aiInstructions(posting.description), extra });

/** What the second look needs: the AI provider, its options and the language to write in. */
type Verifier = { provider: AIProvider; options: Awaited<ReturnType<typeof loadTaskOptions>>; language: string };

/** Null without an AI provider that works: what a decision model of its own scored then keeps its one look. */
async function loadVerifier(): Promise<Verifier | null> {
  if (!(await isAiConfigured())) return null;
  try {
    const [provider, options, { studyLanguage }] = await Promise.all([getAiProvider(), loadTaskOptions(), loadSettings()]);
    return { provider, options, language: studyLanguage };
  } catch (error) {
    if (error instanceof AiError) return null;
    throw error;
  }
}

/**
 * The second look at a posting worth it: what it finds was said to be shown
 * and isn't comes down, and the score is added up again. When it fails the
 * first score stays, marked as not double-checked; only a cancelled one fails.
 */
async function verified(
  first: { fit: PostingFit; answers: FactorAnswers },
  posting: ScoringPosting,
  profile: ScoringProfile,
  { provider, options, language }: Verifier,
  signal: AbortSignal,
): Promise<{ fit: PostingFit; version: string | null }> {
  const { context, warnings } = first.fit.breakdown!;
  const { candidate } = scoringState(posting, profile);
  const lines = first.answers.requirements.flatMap((requirement, index) =>
    requirement.covered || requirement.partial ? [{ index, text: requirement.text, evidence: requirement.evidence ?? "", covered: requirement.covered }] : [],
  );
  try {
    const { data, promptVersion } = await verifyFit(provider, { title: posting.title, company: posting.company, lines, candidate, language }, { ...options, signal });
    const { answers, lowered, complete } = lowerChecked(first.answers, data, candidate);
    const verdict = data.verdict ? { verdict: data.verdict } : {};
    return { fit: withExtra(answers, posting, { context, warnings, verified: complete, ...(lowered.length > 0 ? { lowered } : {}), ...verdict }), version: promptVersion };
  } catch (error) {
    if (signal.aborted) throw error;
    // An AiError says what went wrong in words of its own, never the posting's or the profile's.
    logServerError("Double-checking a fit", error);
    return { fit: withExtra(first.answers, posting, { context, warnings, verified: false }), version: null };
  }
}

/**
 * The scoring model Settings → Scoring chose, set up once for any number of
 * postings. Fails as an AiError when it isn't set up. (Xperia fork) `verify`,
 * on unless said otherwise, gives the postings worth it a second look.
 */
export async function loadPostingScorer({ verify = true }: { verify?: boolean } = {}): Promise<PostingScorer> {
  const config = await loadScoringConfig();
  const answer = await SCORING_MODELS[config.scorer].load(config);
  const verifier = verify ? await loadVerifier() : null;
  return async (posting, profile, signal) => {
    const { answers, scoredWith } = await answer(posting, profile, signal);
    const first = fitOf(answers, posting, profile);
    const odds = oddsOf(first.fit.breakdown);
    if (!verifier || !odds || odds.score < VERIFY_FROM_ODDS) return { data: first.fit, scoredWith };
    const { fit, version } = await verified(first, posting, profile, verifier, signal);
    return { data: fit, scoredWith: version ? `${scoredWith} + ${version}` : scoredWith };
  };
}

/** "Test connection" for a scoring model (E25-2): one short question, timed. */
export async function testScorer(scorer: Scorer, timeoutMs: number): Promise<{ connected: true; model: string; seconds: number } | { connected: false; message: string }> {
  const config = await loadScoringConfig();
  const problem = await SCORING_MODELS[scorer].problem(config);
  if (problem) return { connected: false, message: problem };
  const started = performance.now();
  try {
    const { model } = await SCORING_MODELS[scorer].test(config, timeoutMs);
    return { connected: true, model, seconds: Math.round((performance.now() - started) / 100) / 10 };
  } catch (error) {
    if (error instanceof AiError) return { connected: false, message: error.message };
    throw error;
  }
}

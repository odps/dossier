import { z } from "zod";

import type { FactorAnswers, LoweredLine, RequirementAnswer } from "@/lib/scoring/factors";
import type { scoringState } from "@/lib/scoring/questions";

import { LONG_ANSWER_TOKENS } from "../provider";
import { neutralised, wrapped } from "../untrusted";

import { system, UNTRUSTED_POSTING, type Task } from "./prompt-parts";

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

const answerSchema = z.object({
  checks: z.array(z.object({ line: z.number(), verdict: z.enum(["holds", "partly", "no"]), quote: z.string(), why: z.string() })),
  verdict: z.string(),
});

const INSTRUCTIONS = `You check another reader's work, as a sceptical recruiter would. They said which requirements of a job posting a candidate's profile shows. You look at each of those lines again and say, as JSON, whether the profile really shows it. You can't add lines or find new strengths.

checks: for every numbered line, once each, with its number as line:
- verdict:
  "holds": the profile clearly shows all of what the line asks for.
  "partly": it shows only part of it, or a lower level of it.
  "no": nothing in the profile shows it, or only something loosely related.
- quote: for "holds" and "partly", the words of the profile that show it, copied exactly as written, without adding anything, from one place, at most 15 words; for "no", "".
- why: for "partly" and "no", one short sentence: what's missing between the line and the profile. "" for "holds".

How to judge:
- A line that asks for several things joined by "and" or commas holds only when the profile shows every one of them. When they're alternatives or examples ("or", "such as", "like", "o", "como"), one is enough.
- "Advanced", "expert", "solid" or "proven" needs real use in paid work, not only the skill in a list. A personal project, a course or a proof of concept is at most "partly" for it.
- A similar tool isn't the tool asked for: it's at most "partly".
- Years are judged by candidate.seniority.yearsOfRelevantWork when it's given, not by all paid work.
- The profile not mentioning something doesn't mean the candidate doesn't know it. Write "your profile doesn't show…", never "you don't have…" or "you don't know…".

verdict: one or two sentences to the candidate ("you", informally) on their real chances with this posting: what speaks for them most, and what stands in the way most. Plain and honest, without praise or encouragement, and without a number or a score.`;

const trimmed = (text: string, max: number) => text.replace(/\s+/g, " ").trim().slice(0, max).trimEnd();

/** The second look. The name, contact details, references and links are never sent: `candidate` doesn't have them. */
export const verifyFit: Task<VerifyFitInput, VerifyFitResult> = async (provider, { title, company, lines, candidate, language }, { signal }) => {
  const answer = await provider.complete({
    task: "verify-fit",
    system: system(
      INSTRUCTIONS,
      "Use only facts that are in the candidate's profile. Never invent or assume an employer, skill, date or credential. Never use age, gender, nationality, ethnicity, religion, disability, family status or any other protected characteristic.",
      UNTRUSTED_POSTING,
      `Write verdict and every why in ${language}. Copy each quote as it is in the profile.`,
    ),
    messages: [
      {
        role: "user",
        content: [
          `The candidate:\n${JSON.stringify(candidate, null, 2)}`,
          `The job and its lines:\n${wrapped("posting", [`Title: ${title}`, `Company: ${company}`, ...lines.map((line) => `${line.index}: ${line.text}`)].join("\n"))}`,
          `What the other reader said shows each line:\n${lines.map((line) => `${line.index}: ${line.covered ? "covered" : "partly covered"}. ${neutralised(line.evidence) || "(no reason given)"}`).join("\n")}`,
        ].join("\n\n"),
      },
    ],
    schema: answerSchema,
    schemaName: "fit_check",
    creativity: "FAITHFUL",
    effort: "low",
    maxTokens: LONG_ANSWER_TOKENS,
    signal,
  });
  const asked = new Set(lines.map((line) => line.index));
  const checks = new Map<number, VerifyFitResult["checks"][number]>();
  for (const { line, verdict, quote, why } of answer.checks) {
    if (asked.has(line) && !checks.has(line)) checks.set(line, { index: line, verdict, quote: trimmed(quote, 400), why: trimmed(why, 300) });
  }
  return { data: { checks: [...checks.values()], verdict: trimmed(answer.verdict, 500) }, promptVersion: VERIFY_FIT_VERSION };
};

/** Words only, without accents or punctuation, for finding a quote wherever it was cut. */
const plain = (text: string) =>
  ` ${text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}+#]+/gu, " ")
    .trim()} `;

const textsOf = (value: unknown): string[] => (value !== null && typeof value === "object" ? Object.values(value).flatMap(textsOf) : [String(value)]);

/**
 * The answers with what the second look brought down. Only ever lower: a
 * line that holds stays, one it skipped too, and one whose quote isn't in the
 * profile counts as partly shown at most. `complete` when it looked at every
 * line it was given.
 */
export function lowerChecked(answers: FactorAnswers, { checks }: VerifyFitResult, candidate: VerifyFitInput["candidate"]): { answers: FactorAnswers; lowered: LoweredLine[]; complete: boolean } {
  // With its fields' names, for "yearsOfRelevantWork: 1.4", and without them, for a role and its company.
  const profile = plain(JSON.stringify(candidate).replace(/\\[nrt"]/g, " ")) + plain(textsOf(candidate).join(" "));
  const byLine = new Map(checks.map((check) => [check.index, check]));
  const lowered: LoweredLine[] = [];
  let complete = true;
  const requirements = answers.requirements.map((requirement, index): RequirementAnswer => {
    const partly = !requirement.covered && requirement.partial === true;
    if (!requirement.covered && !partly) return requirement;
    const check = byLine.get(index);
    if (!check) {
      complete = false;
      return requirement;
    }
    const quote = plain(check.quote);
    const found = quote.trim().length > 1 && profile.includes(quote);
    const holds = check.verdict === "holds" && found;
    if (holds || (partly && check.verdict !== "no")) return requirement;
    const { text, mustHave, evidence, skill } = requirement;
    const to = check.verdict === "no" ? "missing" : "partly";
    lowered.push({ text, from: partly ? "partly" : "covered", to, why: check.why || (check.verdict === "holds" ? "The profile's words that would show it couldn't be found." : "") });
    return { text, mustHave, covered: false, evidence: to === "partly" ? evidence : null, ...(skill === undefined ? {} : { skill }), ...(to === "partly" ? { partial: true } : {}) };
  });
  return { answers: { ...answers, requirements }, lowered, complete };
}

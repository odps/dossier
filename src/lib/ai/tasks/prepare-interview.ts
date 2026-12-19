import { z } from "zod";

import type { Extracted, Match } from "@/lib/application-data";
import type { ProfileData } from "@/lib/profile";

import {
  applicationFacts,
  candidateFacts,
  jobForPrompt,
  languageRule,
  NO_EM_DASHES,
  profileForPrompt,
  system,
  truthfulness,
  UNTRUSTED_POSTING,
  type Task,
} from "./prompt-parts";

const PREPARE_INTERVIEW_VERSION = "prepare-interview@2";

// "Getting ready" (E30-6, U3): a short checklist for the next interview,
// from the job's requirements and the interview, written only when the user
// clicks Prepare.

/** A story for a must-have (Xperia): its STAR parts, from one role of the profile. */
const storySchema = z.object({
  requirement: z.string(),
  /** The role's id in the profile, or "" when no role shows it. */
  roleId: z.string(),
  situation: z.string(),
  task: z.string(),
  action: z.string(),
  result: z.string(),
});

const answerSchema = z.object({
  items: z.array(z.object({ text: z.string(), why: z.string() })),
  /** Optional for models from before (Xperia). */
  stories: z.array(storySchema).nullable().optional(),
});

const INSTRUCTIONS = `You write a short checklist to help a candidate get ready for one job interview, as JSON.

- items: 4 to 6 things to do before this interview, most useful first. Each text is one short line that starts with a verb, e.g. "Prepare a payments story for the fintech gap".
- why: 2 to 5 words on where it comes from, e.g. "From a must-have", "For the payments gap", "From the posting".
- Build them from the job's requirements, the candidate's profile and the interview: a story for a strength the job asks for, an honest answer for a gap, questions to ask the people they'll meet, anything practical about the place or length.
- stories: one STAR story for each must-have requirement (mustHave true; every requirement when none is marked) that the profile shows, at most 5: the requirement in the job's words, roleId (the id of the role in the profile it comes from), then situation, task, action and result, a sentence each, only from what that role, its bullets and the candidate's facts say. Where the profile doesn't say the result, write "Result: add your own numbers" in the candidate's language rather than inventing one. Leave out a must-have no role shows: the checklist gives it an honest answer instead.
- Never suggest claiming experience, skills, numbers or credentials the profile doesn't show.`;

export type PrepareInput = {
  profile: ProfileData;
  extracted: Extracted;
  match: Match | null;
  /** The round and what's known about it. */
  interview: { round: number; minutes: number | null; place: string; people: string };
  /** What the candidate tells the AI for this application (APP-15). */
  facts: string[];
};

/** One checklist line: what to do, and where it comes from. */
type PrepareItem = { text: string; why: string };

/** How many STAR stories come back as checklist lines at most. */
const MAX_STORIES = 5;

/**
 * E30-6: the checklist, 6 lines at most, then a STAR story per must-have
 * (Xperia) as lines of their own: "STAR for “…” (from Senior Designer at
 * Acme): S … T … A … R …", from the role the model named. A story from a role
 * the profile doesn't have is dropped, so it never comes from nowhere.
 */
export const prepareInterview: Task<PrepareInput, PrepareItem[]> = async (provider, { profile, extracted, match, interview, facts }, options) => {
  const answer = await provider.complete({
    task: "prepare-interview",
    system: system(INSTRUCTIONS, truthfulness(options.strict), candidateFacts(profile, facts), languageRule(options.language), UNTRUSTED_POSTING, NO_EM_DASHES),
    messages: [
      {
        role: "user",
        content: [
          `The candidate's profile:\n${profileForPrompt(profile)}`,
          `The job:\n${jobForPrompt(extracted, match)}`,
          `The interview: round ${interview.round}${interview.minutes ? `, ${interview.minutes} minutes` : ""}${interview.place ? `, ${interview.place}` : ""}${interview.people.trim() ? `, with ${interview.people.split("\n").join(", ")}` : ""}.`,
          applicationFacts(facts, profile),
        ]
          .filter(Boolean)
          .join("\n\n"),
      },
    ],
    schema: answerSchema,
    schemaName: "interview_checklist",
    creativity: options.creativity,
    signal: options.signal,
  });
  const items = answer.items.map((item) => ({ text: item.text.trim(), why: item.why.trim() })).filter((item) => item.text);
  return { data: [...items.slice(0, 6), ...starStories(answer.stories ?? [], profile)], promptVersion: PREPARE_INTERVIEW_VERSION };
};

/** The model's stories as checklist lines, each from a role the profile has, at most five. */
function starStories(stories: z.infer<typeof storySchema>[], profile: ProfileData): PrepareItem[] {
  return stories
    .flatMap((story) => {
      const role = profile.experience.find((entry) => entry.id === story.roleId.trim());
      const parts = [story.situation, story.task, story.action, story.result].map((part) => part.trim());
      if (!role || !story.requirement.trim() || parts.some((part) => !part)) return [];
      const where = [role.role.trim(), role.company.trim()].filter(Boolean).join(" at ");
      const [s, t, a, r] = parts;
      return [{ text: `STAR for “${story.requirement.trim()}”: S: ${s} T: ${t} A: ${a} R: ${r}`, why: `From ${where || "your profile"}` }];
    })
    .slice(0, MAX_STORIES);
}

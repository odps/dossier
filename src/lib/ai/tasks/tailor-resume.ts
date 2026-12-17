import { z } from "zod";

import { unitsSchema, type Extracted, type Match, type Unit } from "@/lib/application-data";
import { publicationLabel } from "@/lib/citation";
import { documentLabels, ENGLISH_LABELS, languagesLine, type DocumentLabels } from "@/lib/document-labels";
import { customSectionUnits } from "@/lib/custom-section-units";
import { certificationLabel, resumeCertifications, resumeCustomSections, resumePublications, sameName, type ProfileData } from "@/lib/profile";
import { lineText } from "@/lib/changed-lines";
import { inEditorOrder, skillsText } from "@/lib/skill-groups";
import { isBulletUnit } from "@/lib/unit-text";

import { checkFacts, guardSources, guardUnits, type FactSources } from "../fact-guard";
import { LONG_ANSWER_TOKENS } from "../provider";

import {
  applicationFacts,
  candidateFacts,
  CREATIVITY,
  jobForPrompt,
  languageRule,
  NO_CLICHES,
  NO_EM_DASHES,
  POSTING_TERMS,
  postingForWriting,
  profileForPrompt,
  requirementTexts,
  servedRequirements,
  SERVES_RULE,
  system,
  truthfulness,
  UNTRUSTED_POSTING,
  type Task,
} from "./prompt-parts";

const TAILOR_RESUME_VERSION = "tailor-resume@12";

/** A bullet, and which requirements it serves (E30-4); a plain line from a model that leaves them out. */
// Nullable as well as optional: strict JSON schemas (zodResponseFormat) refuse a field that's only optional.
const bulletSchema = z.union([z.string(), z.object({ text: z.string(), serves: z.array(z.number().int()).nullable().optional() })]);

const answerSchema = z.object({
  /** The line under the name, for this job (Xperia); the profile's own when missing. */
  headline: z.string().nullable().optional(),
  summary: z.string(),
  /** The requirements the summary serves (E30-4). */
  summaryServes: z.array(z.number().int()).nullable().optional(),
  roles: z.array(z.object({ id: z.string(), bullets: z.array(bulletSchema) })),
  projects: z.array(z.object({ id: z.string(), bullets: z.array(bulletSchema) })),
  /** The profile's skills, most relevant first; leave out ones that don't help. */
  skills: z.array(z.string()),
  education: z.array(z.object({ id: z.string(), notes: z.string() })),
});

const INSTRUCTIONS = `You tailor a candidate's resume to one job, as JSON, the way a senior recruiter would want to read it.

- headline: the line under the candidate's name. The job's own title (e.g. "Senior Product Designer") when the profile shows the candidate does that work at that level; otherwise the profile's headline, moved toward the job only as far as the profile backs it. A title, maybe with one specialism the profile shows ("Product Designer · Design Systems"), never a sentence.
- summary: 2–3 sentences in the first person without "I" at the start of every sentence, about the candidate as this job would see them.
- roles: every role from the profile, by id, with 2–5 bullets each, volunteering too. Lead with what this job cares about, keep each bullet to one line, and start with a verb. Put the measurable result first when the profile gives one (a number, a scale, an outcome), then how: "Grew the app to 120k users by…" rather than "Designed the app, which grew to 120k users". Never invent a number to have one.
- Older roles matter less: a role listed under "Roles that ended more than 10 years ago" gets 1–2 bullets, unless it's the closest the candidate has to this job.
- projects: every project from the profile, by id, with 1–3 bullets each, written like the roles' bullets: what was built and what it shows that this job cares about.
- skills: the candidate's own skills, most relevant to this job first. Copy their names exactly; you may leave out ones that don't help.
- education: every entry by id, with its notes shortened or left empty.
- The profile's certifications, publications and otherSections go on the resume word for word, so don't answer with them; the summary may mention them.
- The posting is there for what the role is really about: which of the candidate's work to lead with, and in whose words.
- Write like the person, not a form: vary how the bullets are built, and keep what's particular about the work.
- Each bullet is {"text", "serves"}, and summaryServes is the summary's serves.`;

/** (Xperia fork) The user answers Dossier's questions with facts, so that's where a must-have may be. */
const FACTS_FIRST =
  "Before you write about a must-have, look for it in what the candidate told you (factsAboutMe, and for this application) too: it may show it better than their bullets do. It goes in the summary, or in the role or project it's about.";

export type TailorInput = {
  profile: ProfileData;
  extracted: Extracted;
  match: Match | null;
  /** What the candidate tells the AI for this application (APP-15). */
  facts: string[];
  /** The posting as pasted, for what the role is about (Xperia fork) and for the fact guard. */
  posting: string;
  /** Keep the profile's order of skills, set by hand, instead of the most relevant first (public issue 62). */
  keepSkillOrder?: boolean;
  /** For which roles are old; today by default. */
  today?: Date;
};

/** APP-4: the tailored resume as units (summary, each role, each project, skills, each degree, each certification, each publication, languages). */
export const tailorResume: Task<TailorInput, Unit[]> = async (provider, { profile, extracted, match, facts, posting, keepSkillOrder = false, today = new Date() }, options) => {
  const told = candidateFacts(profile, facts);
  const answer = await provider.complete({
    task: "tailor-resume",
    system: system(
      INSTRUCTIONS,
      SERVES_RULE,
      truthfulness(options.strict),
      told && `${told}\n${FACTS_FIRST}`,
      CREATIVITY[options.creativity],
      languageRule(options.language),
      POSTING_TERMS,
      NO_CLICHES,
      UNTRUSTED_POSTING,
      NO_EM_DASHES,
    ),
    messages: [
      {
        role: "user",
        content: [
          `The candidate's profile:\n${profileForPrompt(profile)}`,
          olderRoles(profile, today),
          `The job:\n${jobForPrompt(extracted, match, { numbered: true })}`,
          posting.trim() && `The posting:\n${postingForWriting(posting)}`,
          applicationFacts(facts, profile),
        ]
          .filter(Boolean)
          .join("\n\n"),
      },
    ],
    schema: answerSchema,
    schemaName: "tailored_resume",
    creativity: options.creativity,
    // Every role's bullets with what they serve: a long answer for a long career.
    maxTokens: LONG_ANSWER_TOKENS,
    signal: options.signal,
  });
  // The languages line in the resume's language: the chosen one, or the posting's.
  const units = resumeUnits(profile, answer, documentLabels(options.language ?? extracted.language), { keepSkillOrder, requirements: requirementTexts(extracted, match) });
  if (!options.strict) return { data: units, promptVersion: TAILOR_RESUME_VERSION };
  // E6-6: in strict mode, what the posting asks for and the profile doesn't show comes out
  // (Xperia), and what else the profile doesn't back is noted.
  const sources = guardSources(profile, extracted, posting, facts, today);
  return { data: guardUnits(withoutUnsupported(units, profile, sources), sources), promptVersion: TAILOR_RESUME_VERSION };
};

/** Roles count as old after this many years. */
const OLD_ROLE_YEARS = 10;

/** The roles that ended more than ten years ago, by id, for fewer bullets; null when none did. */
export function olderRoles(profile: ProfileData, today = new Date()): string | null {
  const cutoff = today.getFullYear() * 12 + today.getMonth() - OLD_ROLE_YEARS * 12;
  const old = profile.experience.filter((entry) => !entry.current && entry.endYear !== null && entry.endYear * 12 + ((entry.endMonth ?? 12) - 1) < cutoff);
  return old.length > 0 ? `Roles that ended more than ${OLD_ROLE_YEARS} years ago: ${old.map((entry) => entry.id).join(", ")}.` : null;
}

/** A text's sentences, for taking one out. */
const sentences = (text: string) => text.split(/(?<=[.!?])\s+/).filter((sentence) => sentence.trim());

/**
 * The resume without claims of what the posting asks for and the profile
 * doesn't show (Xperia): a bullet that makes one is left out, and a summary
 * sentence too; a role, project, degree or summary with nothing left goes back
 * to the profile's own words, which are true by definition, and a headline to
 * the profile's.
 */
export function withoutUnsupported(units: Unit[], profile: ProfileData, sources: FactSources): Unit[] {
  const supported = (text: string) => checkFacts(text, sources).unsupported.length === 0;
  return units.flatMap((unit): Unit[] => {
    if (["skills", "languages"].includes(unit.id) || supported(unit.text)) return [unit];
    if (unit.id === "headline") return profile.basics.headline.trim() ? [{ id: unit.id, label: unit.label, text: profile.basics.headline.trim() }] : [];
    const bullets = isBulletUnit(unit.id);
    const kept = (bullets ? unit.text.split("\n") : sentences(unit.text)).filter(supported);
    if (kept.length === 0) return [{ id: unit.id, label: unit.label, text: ownText(unit.id, profile) }];
    const text = kept.join(bullets ? "\n" : " ");
    // What the kept lines serve stays (E30-4); a summary's one entry is the whole of it, now shorter.
    const lines = new Set(kept.map(lineText));
    const serves = bullets ? unit.serves?.filter((entry) => lines.has(entry.line)) : unit.serves?.map((entry) => ({ ...entry, line: lineText(text) }));
    return [{ id: unit.id, label: unit.label, text, ...(serves && serves.length > 0 ? { serves } : {}) }];
  });
}

/** The profile's own words for a written unit; empty for one it has none for. */
export function ownText(unitId: string, profile: ProfileData): string {
  const id = unitId.slice(unitId.indexOf(":") + 1);
  if (unitId === "summary") return profile.basics.summary.trim();
  if (unitId.startsWith("experience:")) return profile.experience.find((entry) => entry.id === id)?.bullets.trim() ?? "";
  if (unitId.startsWith("project:")) return profile.projects.find((entry) => entry.id === id)?.bullets.trim() ?? "";
  if (unitId.startsWith("education:")) return profile.education.find((entry) => entry.id === id)?.notes.trim() ?? "";
  return "";
}

/**
 * Turns the answer into units, trusting nothing: unknown roles, projects and
 * degrees are dropped, skills must be the profile's own, and a role or
 * project the model skipped keeps its bullets from the profile. The certifications, publications,
 * custom sections and languages come from the profile, all but the languages word for word (#293, #218, #298),
 * and languages with their levels in the words of `labels`.
 */
export function resumeUnits(
  profile: ProfileData,
  answer: z.infer<typeof answerSchema>,
  labels: DocumentLabels = ENGLISH_LABELS,
  { keepSkillOrder = false, requirements = [] }: { keepSkillOrder?: boolean; requirements?: readonly string[] } = {},
): Unit[] {
  const roles = new Map(answer.roles.map((role) => [role.id, role.bullets]));
  const projects = new Map(answer.projects.map((project) => [project.id, project.bullets]));
  // A role's or project's lines, and which requirements each serves (E30-4).
  const lines = (bullets: z.infer<typeof bulletSchema>[] | undefined, fallback: string) => {
    const kept = (bullets ?? fallback.split("\n")).map((bullet) => (typeof bullet === "string" ? { text: bullet.trim() } : { text: bullet.text.trim(), serves: bullet.serves })).filter((bullet) => bullet.text);
    const serves = kept.flatMap((bullet) => {
      const served = servedRequirements("serves" in bullet ? bullet.serves : undefined, requirements);
      return served.length > 0 ? [{ line: lineText(bullet.text), requirements: served }] : [];
    });
    return { text: kept.map((bullet) => bullet.text).join("\n"), ...(serves.length > 0 ? { serves } : {}) };
  };
  const summaryServes = servedRequirements(answer.summaryServes, requirements);
  const notes = new Map(answer.education.map((entry) => [entry.id, entry.notes]));
  const kept = [...new Set(answer.skills.flatMap((name) => profile.skills.find((skill) => sameName(skill.name, name)) ?? []))];
  // In the profile's order when the user set one (public issue 62), else as the model ranked them.
  const skills = keepSkillOrder ? inEditorOrder(profile.skills).filter((skill) => kept.includes(skill)) : kept;
  const headline = answer.headline?.trim() ?? "";
  const units: Unit[] = [
    // The line under the name, for this job (Xperia); without one, the page shows the profile's.
    ...(headline ? [{ id: "headline", label: "Headline", text: headline }] : []),
    {
      id: "summary",
      label: "Summary",
      text: answer.summary.trim(),
      ...(summaryServes.length > 0 ? { serves: [{ line: lineText(answer.summary), requirements: summaryServes }] } : {}),
    },
    ...profile.experience.map((entry) => ({
      id: `experience:${entry.id}`,
      label: `${entry.company || entry.role} ${entry.volunteering ? "volunteering" : "role"}`,
      ...lines(roles.get(entry.id), entry.bullets),
    })),
    ...profile.projects.map((entry) => ({ id: `project:${entry.id}`, label: `${entry.name || "Untitled"} project`, ...lines(projects.get(entry.id), entry.bullets) })),
    // Most relevant first, a line per group where its first skill comes (#280).
    { id: "skills", label: "Skills", text: skillsText(skills) },
    ...profile.education.map((entry) => ({
      id: `education:${entry.id}`,
      label: entry.degree || entry.school,
      text: (notes.get(entry.id) ?? entry.notes).trim(),
    })),
    ...resumeCertifications(profile.certifications).map((entry) => ({
      id: `certification:${entry.id}`,
      label: certificationLabel(entry.name),
      text: entry.name.trim(),
    })),
    ...resumePublications(profile.publications).map((entry) => ({
      id: `publication:${entry.id}`,
      label: publicationLabel(entry.citation),
      text: entry.citation.trim(),
    })),
    ...resumeCustomSections(profile.customSections).flatMap(customSectionUnits),
    {
      id: "languages",
      label: "Languages",
      text: languagesLine(profile.languages, labels),
    },
  ];
  return unitsSchema.parse(units);
}

/** The resume's units with the profile's own words, for adding a section to a resume that exists (#297). */
export function profileUnits(profile: ProfileData, labels: DocumentLabels = ENGLISH_LABELS): Unit[] {
  return resumeUnits(
    profile,
    { summary: profile.basics.summary, roles: [], projects: [], skills: inEditorOrder(profile.skills).map((skill) => skill.name), education: [] },
    labels,
  );
}

import "server-only";

import { mentions } from "@/lib/ai/fact-guard";
import { profileForPrompt } from "@/lib/ai/tasks/prompt-parts";
import { loadDemand } from "@/lib/demand";
import { skillKey } from "@/lib/demand-count";
import { prisma } from "@/lib/prisma";
import type { ProfileData } from "@/lib/profile";
import { loadProfile } from "@/lib/profile-data";
import { profileIdOr } from "@/lib/profiles";
import { loadSettings } from "@/lib/settings-data";

import { ask, openContent } from "./store";
import { questionWords } from "./words";

// (Xperia fork) A profile never holds everything. What postings keep asking
// for and it doesn't mention is unknown, not missing, so the user is asked.

/** How many postings ask for a skill before it's worth a question. */
const ASKED_FROM = 3;
/** Questions about skills waiting at once, so they never pile up. */
const MAX_OPEN = 3;

/** A language is spoken, not "used in a job": the profile's languages say it, with its level. */
const SPOKEN = new Set(
  "english ingles spanish espanol castellano catalan valenciano valencian gallego galician euskera basque french frances german aleman italian italiano portuguese portugues dutch holandes neerlandes polish polaco russian ruso chinese chino japanese japones arabic arabe swedish sueco".split(" "),
);

/** Nor is a trait something to have used: it shows in what they did. */
const TRAITS = new Set(
  ["communication", "comunicacion", "teamwork", "trabajo en equipo", "leadership", "liderazgo", "problem solving", "resolucion de problemas", "proactivity", "proactividad", "autonomy", "autonomia", "adaptability", "adaptabilidad", "attention to detail", "atencion al detalle", "time management", "organization", "organizacion", "creativity", "creatividad", "curiosity", "curiosidad", "critical thinking", "pensamiento critico", "analytical skills", "capacidad analitica", "collaboration", "colaboracion", "initiative", "iniciativa"].map(skillKey),
);

/** Whether the profile says anything of a skill, anywhere in it: its facts count, what it says it lacks too. */
function known(profile: ProfileData, text: string, name: string): boolean {
  const key = skillKey(name);
  return [...profile.skills, ...profile.languages].some((entry) => skillKey(entry.name) === key) || mentions(text, name) || mentions(text, key);
}

/**
 * Asks about the skills postings keep asking for and the profile doesn't
 * mention, a few at a time, without AI. Gives how many. One asked before and
 * since answered some other way, in the profile or a fact, is taken back.
 */
export async function askAboutRepeatedSkills(profileId: string, now: Date = new Date()): Promise<number> {
  const id = await profileIdOr(profileId);
  const [profile, demand, settings, asked] = await Promise.all([
    loadProfile(id),
    loadDemand(id, now, { scoredToo: true }),
    loadSettings(),
    prisma.question.findMany({ where: { kind: "skill" }, select: { id: true, key: true, status: true, contentEnc: true } }),
  ]);
  const text = profileForPrompt(profile, { includeName: false });
  const hidden = new Set(demand.hidden);

  const open = asked.filter((question) => question.status === "open");
  const settled = open.filter((question) => {
    const data = openContent(question.contentEnc)?.data;
    return data?.skill && data.profileId === id && (hidden.has(skillKey(data.skill)) || known(profile, text, data.skill));
  });
  if (settled.length > 0) await prisma.question.updateMany({ where: { id: { in: settled.map((question) => question.id) }, status: "open" }, data: { status: "dismissed", contentEnc: null } });

  const words = questionWords(settings.studyLanguage);
  const before = new Set(asked.map((question) => question.key));
  let room = MAX_OPEN - (open.length - settled.length);
  let count = 0;
  // The most asked for first.
  for (const item of demand.items) {
    if (room <= 0 || item.count < ASKED_FROM) break;
    const key = `skill:${item.key}`;
    if (item.gapVotes <= item.coveredVotes || before.has(key) || hidden.has(item.key) || TRAITS.has(item.key) || item.key.split(" ").some((word) => SPOKEN.has(word)) || known(profile, text, item.name)) continue;
    const skill = item.name.replace(/\s+/g, " ").trim().slice(0, 60);
    const companies = item.companies.slice(0, 5);
    await ask({ key, kind: "skill", text: words.skill(skill), why: words.skillWhy(item.count, companies.slice(0, 3)), data: { skill, profileId: id, companies, count: item.count } });
    room -= 1;
    count += 1;
  }
  return count;
}

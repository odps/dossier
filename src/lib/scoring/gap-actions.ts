"use server";

import { z } from "zod";

import { action, ActionError } from "@/lib/action";
import { skillKey } from "@/lib/demand-count";
import { prisma } from "@/lib/prisma";
import { resolveQuestion } from "@/lib/questions/resolve";
import { ask, openContent, sealContent } from "@/lib/questions/store";
import { skillFactText } from "@/lib/questions/types";
import { questionWords } from "@/lib/questions/words";
import { loadSettings } from "@/lib/settings-data";

/**
 * (Xperia fork) Says, from a posting's fit, whether the user has a skill it
 * asks for and the profile doesn't mention. It's the same question, with the
 * same answers, as when postings keep asking for a skill (src/lib/questions),
 * so it's never asked again afterwards. The fact is worded in code, as the
 * form showed it.
 */
export const answerGap = action(
  z.object({
    profileId: z.string().min(1).max(64).nullable(),
    skill: z.string().trim().min(1).max(60),
    level: z.enum(["job", "personal", "poc", "none"]),
    detail: z.string().trim().max(500),
    addSkill: z.boolean(),
  }),
  async ({ profileId, skill, level, detail, addSkill }, { toast }): Promise<null> => {
    const key = `skill:${skillKey(skill)}`;
    // "Don't ask me this" was about being asked: now it's the user who answers.
    await prisma.question.deleteMany({ where: { key, status: "dismissed" } });
    // Worded as askAboutRepeatedSkills words it, in the language the user reads studies in.
    const { studyLanguage } = await loadSettings();
    await ask({ key, kind: "skill", text: questionWords(studyLanguage).skill(skill), data: { skill, ...(profileId ? { profileId } : {}) } });
    const question = await prisma.question.findUnique({ where: { key }, select: { id: true, contentEnc: true } });
    if (!question) throw new ActionError("That couldn't be saved. Try again.");
    // Asked before about another profile: the skill goes in, or is hidden from, the one whose fit this is.
    const content = openContent(question.contentEnc);
    if (profileId && content && content.data.profileId !== profileId) {
      await prisma.question.update({ where: { id: question.id }, data: { contentEnc: sealContent({ ...content, data: { ...content.data, profileId } }) } });
    }
    await resolveQuestion({ id: question.id, level, text: detail, factText: skillFactText(skill, level, detail) || null, saveAs: "profile", addSkill: addSkill && profileId !== null });
    toast("Saved in your profile. Score the posting again to count it.");
    return null;
  },
);

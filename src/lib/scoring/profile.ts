import "server-only";

import { AiError } from "@/lib/ai/errors";
import { relevantMonths, relevantRolesOf, type ProfileData } from "@/lib/profile";
import { loadProfile } from "@/lib/profile-data";
import { levelsProblem, loadProfileLevels, loadProfileSettings, loadProfileWorkplace, profileIdOr } from "@/lib/profiles";

import type { ScoringProfile } from "./questions";

/**
 * A profile as scoring models read it (E25-1): its sections (or `data`, such
 * as a tailored resume read as a profile), the levels it's for and where it
 * wants to work; the first profile when `profileId` is missing or gone.
 * Fails as an AiError while its levels aren't chosen: nothing guesses them.
 * (Xperia fork) With the months of relevant work, counted in code.
 */
export async function loadScoringProfile(profileId?: string | null, data?: ProfileData, today = new Date()): Promise<ScoringProfile> {
  const id = await profileIdOr(profileId);
  const [levels, { workplace }, { relevantRoles }, profile] = await Promise.all([loadProfileLevels(id), loadProfileWorkplace(id), loadProfileSettings(id), data ?? loadProfile(id)]);
  if (!levels) {
    const problem = await levelsProblem(id);
    throw AiError.config(`${problem?.message ?? "Set this profile's levels first."} Choose them in Profile → Jobs it's for.`);
  }
  const { ids, guessed } = relevantRolesOf(profile, relevantRoles);
  return { data: profile, levels, workplace, relevant: { roleIds: ids, guessed, months: relevantMonths(profile, ids, today) } };
}

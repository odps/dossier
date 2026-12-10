import "server-only";

import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

import { CustomSectionCountsAs, CustomSectionFormat, LanguageLevel, SkillLevel } from "@/generated/prisma/enums";
import {
  addLanguage,
  addSkill,
  attachNewProjectSkill,
  attachNewSkill,
  createCertification,
  createCustomItem,
  createCustomSection,
  createEducation,
  createExperience,
  createProject,
  createPublication,
  createReference,
  deleteCustomSection,
  removeCertification,
  removeCustomItem,
  removeEducation,
  removeExperience,
  removeLanguage,
  removePhoto,
  removeProject,
  removePublication,
  removeReference,
  removeSkill,
  reorderCertifications,
  reorderCustomItems,
  reorderEntries,
  reorderPublications,
  reorderSkills,
  saveBasics,
  saveCertification,
  saveCustomItem,
  saveCustomSection,
  saveEducation,
  saveExperience,
  savePhoto,
  saveProfileTargetsAction,
  saveProject,
  savePublication,
  saveReference,
  saveWorkDetails,
  setExperienceSkill,
  setPhotoOnResumes,
  setProjectSkill,
  setRoleVolunteering,
  setSkillGroup,
  setSkillLevel,
  setSkillOrder,
  sortEntriesByDate,
} from "@/app/(app)/profile/actions";
import { deleteProfileAction, newProfile, renameProfileAction, setProfileLevels, setProfileWorkplace } from "@/app/(app)/profile/profiles-actions";
import { saveResumeSections, setBaseResumeLanguage, setBaseTheme, setFitBaseResume } from "@/app/(app)/resume/actions";
import { DOCUMENT_LANGUAGES } from "@/lib/document-language";
import { createFact, removeFact, saveFact } from "@/lib/fact-actions";
import { RADII_KM } from "@/lib/job-search/search";
import { prisma } from "@/lib/prisma";
import { loadProfile } from "@/lib/profile-data";
import { PROFILE_LEVELS, type ProfileLevel } from "@/lib/profile-levels";
import { loadProfileLevels, loadProfileSettings, loadProfileWorkplace, loadSidebarProfiles, openProfileId } from "@/lib/profiles";
import { BUILT_IN_SECTIONS } from "@/lib/resume-sections";

import { chooseProfile, confirm, given, page, paging, profileInput, tool, ToolError, via, type SuiteContext } from "./suite";

// (Xperia fork) The profile for an outside agent: read all of it, change
// every section through the Profile page's own actions, and manage the
// profiles. Unlike get_profile, which is what Claude writes applications
// from, these return the contact details too: the agent acts for the user.
// Nothing here is logged but the tool's name (createDossierServer).

/** "startYear" → "start_year": answers use the inputs' names. */
const snakeKey = (key: string) => key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
function snake(row: object, keys: readonly string[]): Record<string, unknown> {
  const values = row as Record<string, unknown>;
  return Object.fromEntries(keys.map((key) => [snakeKey(key), values[key]]));
}

const LEVELS = PROFILE_LEVELS.map((level) => level.value) as [ProfileLevel, ...ProfileLevel[]];
const levelsInput = z
  .object({ from: z.enum(LEVELS), to: z.enum(LEVELS) })
  .describe(`The job levels the profile is for, lowest first: ${PROFILE_LEVELS.map((level) => `${level.value} (${level.label})`).join(", ")}`);

const year = z.number().int().min(1900).max(2100).nullable().optional();
const month = z.number().int().min(1).max(12).nullable().optional();
const dateInputs = {
  start_year: year.describe("Year it started; null to clear"),
  start_month: month.describe("Month it started, 1–12; null for none"),
  end_year: year.describe("Year it ended; null while current or unknown"),
  end_month: month.describe("Month it ended, 1–12"),
  current: z.boolean().optional().describe("Still going on (the end date is then ignored)"),
};
const DATE_KEYS = ["startYear", "startMonth", "endYear", "endMonth", "current"] as const;
type DateInputs = { start_year?: number | null; start_month?: number | null; end_year?: number | null; end_month?: number | null; current?: boolean };
const datesFrom = (input: DateInputs) =>
  given({ startYear: input.start_year, startMonth: input.start_month, endYear: input.end_year, endMonth: input.end_month, current: input.current });

const id = z.string().min(1).max(100);
const skillNames = z.array(z.string().trim().min(1).max(100)).max(50);

/** Its row, or a ToolError saying where to find the ids. */
async function existing<T>(row: Promise<T | null>, what: string): Promise<T> {
  const found = await row;
  if (!found) throw new ToolError(`There's no ${what} with that id. dossier_profile_get lists them with their ids.`);
  return found;
}

/** The names of the skills linked to an entry. */
const skillNamesOf = (links: { skill: { name: string } }[]) => links.map((link) => link.skill.name);

/** Attaches skills by name (new ones are added to the profile) and detaches others, as the role and project editors do. */
async function linkSkills(
  profileId: string,
  attach: readonly string[] | undefined,
  detach: readonly string[] | undefined,
  { add, remove }: { add: (name: string) => Promise<unknown>; remove: (skillId: string) => Promise<unknown> },
) {
  for (const name of attach ?? []) await add(name);
  if (!detach?.length) return;
  const skills = await prisma.skill.findMany({ where: { profileId }, select: { id: true, name: true } });
  for (const name of detach) {
    const skill = skills.find((entry) => entry.name.toLowerCase() === name.toLowerCase());
    if (skill) await remove(skill.id);
  }
}

const EXPERIENCE_KEYS = ["id", "role", "company", "location", "descriptor", "volunteering", "bullets", ...DATE_KEYS] as const;
const PROJECT_KEYS = ["id", "name", "link", "bullets", ...DATE_KEYS] as const;
const EDUCATION_KEYS = ["id", "degree", "school", "notes", ...DATE_KEYS] as const;
const CERTIFICATION_KEYS = ["id", "name", "issuer", "year", "month", "expiryYear", "expiryMonth", "credentialId", "link", "onResumes"] as const;
const PUBLICATION_KEYS = ["id", "citation", "link", "onResumes"] as const;
const REFERENCE_KEYS = ["id", "name", "relation", "company", "email", "phone"] as const;
const CUSTOM_ITEM_KEYS = ["id", "title", "subtitle", ...DATE_KEYS, "details", "link", "onResumes"] as const;
const SKILL_KEYS = ["id", "name", "group", "level", "years"] as const;

const LIST_SECTIONS = ["experience", "education", "projects", "skills", "languages", "certifications", "publications", "references", "custom_sections", "facts"] as const;
const SECTIONS = ["all", "basics", "preferences", "settings", ...LIST_SECTIONS] as const;

/** The profile's settings as dossier_profile_settings_update takes them. */
async function profileSettingsView(profileId: string) {
  const settings = await loadProfileSettings(profileId);
  const theme = await prisma.theme.findUnique({ where: { id: settings.baseThemeId }, select: { name: true } });
  return {
    base_theme_id: settings.baseThemeId,
    base_theme: theme?.name ?? null,
    resume_language: settings.resumeLanguage,
    fit_to_one_page: settings.fitBaseResume,
    skill_order: settings.skillOrder,
    experience_order: settings.experienceOrder,
    project_order: settings.projectOrder,
    education_order: settings.educationOrder,
    resume_sections: { order: settings.resumeSections.order, off: settings.resumeSections.off },
  };
}

export function registerProfileTools(server: McpServer, { linkTo }: SuiteContext): void {
  // ─── Profiles ───────────────────────────────────────────────────────────────

  server.registerTool(
    "dossier_profiles_list",
    {
      title: "List the profiles",
      description:
        "Every profile in Dossier (one per kind of job the user looks for, each a resume of its own), with its id, name, strength (0–100), " +
        "whether it's the open one (the default of every dossier_profile_* tool) and whether it's the first (the default of the older tools such as get_profile).",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true },
    },
    async () =>
      tool("dossier_profiles_list", async () => {
        const [profiles, open] = await Promise.all([loadSidebarProfiles(), openProfileId()]);
        return { profiles: profiles.map((profile, index) => ({ ...profile, open: profile.id === open, first: index === 0 })) };
      }),
  );

  server.registerTool(
    "dossier_profiles_create",
    {
      title: "Create a profile",
      description:
        "Makes a new profile, empty (then levels is required) or a copy of another (copy_from), and opens it. " +
        "The basics, languages, facts and work details stay shared by every profile; the rest is the new profile's own.",
      inputSchema: z.object({
        name: z.string().trim().min(1).max(60).describe("The new profile's name, e.g. 'Product design'"),
        levels: levelsInput.optional(),
        copy_from: z.string().max(200).optional().describe("Copy this profile (name or id) instead of starting empty"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    },
    async ({ name, levels, copy_from }) =>
      tool("dossier_profiles_create", async () => {
        if (copy_from) {
          const from = await chooseProfile(copy_from);
          return { ...(await via(newProfile({ start: "copy", name, from: from.id }))), name, copied_from: from.name };
        }
        if (!levels) throw new ToolError("Say which levels the profile is for (levels: { from, to }), or give copy_from.");
        return { ...(await via(newProfile({ start: "empty", name, levels }))), name };
      }),
  );

  server.registerTool(
    "dossier_profiles_rename",
    {
      title: "Rename a profile",
      description: "Gives a profile (by name or id) a new name; its content, Base resume and applications stay as they are.",
      inputSchema: z.object({ profile: profileInput, name: z.string().trim().min(1).max(60) }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    },
    async ({ profile, name }) =>
      tool("dossier_profiles_rename", async () => {
        const chosen = await chooseProfile(profile);
        await via(renameProfileAction({ id: chosen.id, name }));
        return { id: chosen.id, name };
      }),
  );

  server.registerTool(
    "dossier_profiles_delete",
    {
      title: "Delete a profile",
      description:
        "Deletes a profile with its own sections and Base resume. Applications made from it stay; its agent searches move to another profile. " +
        "The last profile can't be deleted. Needs confirm: true, after asking the user.",
      inputSchema: z.object({ profile: z.string().min(1).max(200).describe("The profile's name or id"), confirm }),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false },
    },
    async ({ profile }) =>
      tool("dossier_profiles_delete", async () => {
        const chosen = await chooseProfile(profile);
        const { id: opened } = await via(deleteProfileAction({ id: chosen.id }));
        return { deleted: chosen.name, open_profile: opened };
      }),
  );

  server.registerTool(
    "dossier_profiles_switch",
    {
      title: "Open another profile",
      description: "Makes a profile the open one: Dossier's Profile and Base resume pages show it, and the dossier_profile_* tools use it when no profile is given.",
      inputSchema: z.object({ profile: z.string().min(1).max(200).describe("The profile's name or id") }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    },
    async ({ profile }) =>
      tool("dossier_profiles_switch", async () => {
        const chosen = await chooseProfile(profile);
        await openProfileId(chosen.id);
        return { open_profile: chosen };
      }),
  );

  // ─── Reading ───────────────────────────────────────────────────────────────

  server.registerTool(
    "dossier_profile_get",
    {
      title: "Read the whole profile",
      description:
        "One profile in full, with ids for the dossier_profile_* tools: basics and contact details, headline and summary, job preferences (target roles, salary, notice period, availability, work permit, driving licence, GitHub, portfolio), " +
        "levels and where it wants to work, the Base resume settings, and its experience, education, projects, skills (with level and years), languages, certifications, publications, references, custom sections and facts. " +
        "section returns one part only; long lists come in pages (offset, limit, next_offset). The photo itself is never returned.",
      inputSchema: z.object({
        profile: profileInput,
        section: z.enum(SECTIONS).default("all").describe("One part of the profile, or all"),
        ...paging,
      }),
      annotations: { readOnlyHint: true },
    },
    async ({ profile, section, offset, limit }) =>
      tool("dossier_profile_get", async () => {
        const chosen = await chooseProfile(profile);
        const [data, levels, { workplace }, open, links] = await Promise.all([
          loadProfile(chosen.id),
          loadProfileLevels(chosen.id),
          loadProfileWorkplace(chosen.id),
          openProfileId(),
          Promise.all([
            prisma.experienceSkill.findMany({ where: { experience: { profileId: chosen.id } }, select: { experienceId: true, skill: { select: { name: true } } } }),
            prisma.projectSkill.findMany({ where: { project: { profileId: chosen.id } }, select: { projectId: true, skill: { select: { name: true } } } }),
          ]),
        ]);
        const [roleSkills, projectSkills] = links;
        const want = (part: (typeof SECTIONS)[number]) => section === "all" || section === part;
        const list = <T>(items: readonly T[]) => page(items, offset, limit);
        const preferences = data.preferences;
        return {
          profile: { id: chosen.id, name: chosen.name, open: chosen.id === open },
          ...(want("basics")
            ? {
                basics: { ...snake(data.basics, ["name", "headline", "email", "phone", "website", "address", "city", "country", "linkedin", "summary", "showAge"]), date_of_birth: data.basics.dob },
                photo: { has_photo: data.photo !== null, on_resumes: data.photo?.onResumes ?? null },
                shared: "headline and summary are this profile's own; the other basics, the languages, the facts and the work details (links, notice period, availability, work permit, driving licence) are shared by every profile",
              }
            : {}),
          ...(want("preferences") && preferences
            ? {
                preferences: {
                  target_roles: preferences.targetRoles,
                  salary_min: preferences.salaryExpectationMin,
                  salary_target: preferences.salaryExpectationTarget,
                  salary_currency: preferences.salaryCurrency,
                  github_url: preferences.githubUrl,
                  portfolio_url: preferences.portfolioUrl,
                  notice_period: preferences.noticePeriod,
                  available_from: preferences.availableFrom,
                  work_permit: { eu: preferences.workPermit.eu, countries: preferences.workPermit.countries, needs_sponsorship: preferences.workPermit.needsSponsorship },
                  driving_licence: preferences.drivingLicence,
                  levels,
                  workplace: snake(workplace, ["modes", "radiusKm", "otherPlaces", "remoteOpenTo", "remoteCountries", "relocate", "relocatePlaces"]),
                },
              }
            : {}),
          ...(want("settings") ? { settings: await profileSettingsView(chosen.id) } : {}),
          ...(want("experience")
            ? { experience: list(data.experience.map((entry) => ({ ...snake(entry, EXPERIENCE_KEYS), skills: roleSkills.filter((link) => link.experienceId === entry.id).map((link) => link.skill.name) }))) }
            : {}),
          ...(want("education") ? { education: list(data.education.map((entry) => snake(entry, EDUCATION_KEYS))) } : {}),
          ...(want("projects")
            ? { projects: list(data.projects.map((entry) => ({ ...snake(entry, PROJECT_KEYS), skills: projectSkills.filter((link) => link.projectId === entry.id).map((link) => link.skill.name) }))) }
            : {}),
          ...(want("skills") ? { skills: list(data.skills.map((entry) => snake(entry, SKILL_KEYS))) } : {}),
          ...(want("languages") ? { languages: list(data.languages) } : {}),
          ...(want("certifications") ? { certifications: list(data.certifications.map((entry) => snake(entry, CERTIFICATION_KEYS))) } : {}),
          ...(want("publications") ? { publications: list(data.publications.map((entry) => snake(entry, PUBLICATION_KEYS))) } : {}),
          ...(want("references") ? { references: list(data.references.map((entry) => snake(entry, REFERENCE_KEYS))) } : {}),
          ...(want("custom_sections")
            ? {
                custom_sections: list(
                  data.customSections.map((entry) => ({ id: entry.id, title: entry.title, format: entry.format, counts_as: entry.countsAs, items: entry.items.map((item) => snake(item, CUSTOM_ITEM_KEYS)) })),
                ),
              }
            : {}),
          ...(want("facts") ? { facts: list(data.facts) } : {}),
          link: linkTo(`/profile?profile=${chosen.id}`),
        };
      }),
  );

  // ─── Basics, preferences and settings ────────────────────────────────────────

  server.registerTool(
    "dossier_profile_basics_update",
    {
      title: "Change the basics and contact details",
      description:
        "Changes the given basics, leaving the rest as they are: name, contact details, address, links, date of birth, and the profile's headline and summary. " +
        "Only headline and summary are the profile's own; every other field is shared by all profiles. An empty string clears a field.",
      inputSchema: z.object({
        profile: profileInput,
        name: z.string().max(200).optional(),
        headline: z.string().max(300).optional().describe("One line under the name, e.g. 'Senior product designer'"),
        email: z.string().max(320).optional(),
        phone: z.string().max(60).optional(),
        date_of_birth: z.union([z.literal(""), z.iso.date()]).optional().describe("YYYY-MM-DD, or '' to clear"),
        show_age: z.boolean().optional().describe("Print the age on resumes"),
        website: z.string().max(500).optional(),
        linkedin: z.string().max(500).optional(),
        address: z.string().max(300).optional(),
        city: z.string().max(120).optional(),
        country: z.string().max(120).optional(),
        summary: z.string().max(5000).optional().describe("The profile's summary paragraph"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    },
    async ({ profile, date_of_birth, show_age, ...fields }) =>
      tool("dossier_profile_basics_update", async () => {
        const chosen = await chooseProfile(profile);
        const { basics } = await loadProfile(chosen.id);
        const changes = given({ ...fields, dob: date_of_birth, showAge: show_age });
        await via(saveBasics({ profileId: chosen.id, ...basics, ...changes }));
        return { profile: chosen.name, changed: Object.keys(changes).map(snakeKey) };
      }),
  );

  const workplaceInput = z
    .object({
      modes: z.array(z.enum(["ONSITE", "HYBRID", "REMOTE"])).min(1).max(3).optional().describe("Ways of working it takes"),
      radius_km: z.literal(RADII_KM).optional().describe("On-site and hybrid: how far from the shared address's city"),
      other_places: z.array(z.string().trim().min(1).max(100)).max(20).optional().describe("On-site and hybrid: other cities or countries too"),
      remote_open_to: z.enum(["country", "countries", "anywhere"]).optional().describe("Remote for employers in the user's country, in remote_countries, or anywhere"),
      remote_countries: z.array(z.string().regex(/^[a-z]{2}$/)).max(60).optional().describe("Two-letter country codes in lower case, for remote_open_to 'countries'"),
      relocate: z.boolean().optional().describe("Willing to move"),
      relocate_places: z.array(z.string().trim().min(1).max(100)).max(20).optional(),
    })
    .describe("Where the profile wants to work; the fields given change, the rest stay");

  server.registerTool(
    "dossier_profile_preferences_update",
    {
      title: "Change the job preferences",
      description:
        "Changes what application forms and recruiters ask, leaving what isn't given: the profile's own target roles and salary expectation (gross a year), levels and where it wants to work; " +
        "and the work details shared by every profile: GitHub and portfolio links, notice period, available from, work permit and driving licence.",
      inputSchema: z.object({
        profile: profileInput,
        target_roles: z.array(z.string().trim().min(1).max(120)).max(20).optional().describe("Job titles the profile is after"),
        salary_min: z.number().int().min(0).max(100_000_000).nullable().optional().describe("The least it would take, gross a year; null to clear"),
        salary_target: z.number().int().min(0).max(100_000_000).nullable().optional().describe("What it aims for, gross a year; null to clear"),
        salary_currency: z.string().max(3).optional().describe("ISO 4217 code such as EUR, or '' to clear"),
        github_url: z.string().max(500).optional(),
        portfolio_url: z.string().max(500).optional(),
        notice_period: z.string().max(120).optional().describe("As the user says it, e.g. '1 month'"),
        available_from: z.iso.date().nullable().optional().describe("YYYY-MM-DD, or null"),
        work_permit: z
          .object({ eu: z.boolean().optional(), countries: z.array(z.string().trim().min(1).max(80)).max(30).optional(), needs_sponsorship: z.boolean().optional() })
          .optional()
          .describe("May work in the EU/EEA, in other countries by name, and whether it needs sponsorship elsewhere"),
        driving_licence: z.object({ held: z.boolean().nullable().optional(), type: z.string().max(40).optional() }).optional().describe("held null for not said; type such as 'B'"),
        levels: levelsInput.optional(),
        workplace: workplaceInput.optional(),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    },
    async (input) =>
      tool("dossier_profile_preferences_update", async () => {
        const chosen = await chooseProfile(input.profile);
        const { preferences } = await loadProfile(chosen.id);
        if (!preferences) throw new ToolError("This profile's preferences can't be read.");
        const changed: string[] = [];
        if ([input.target_roles, input.salary_min, input.salary_target, input.salary_currency].some((value) => value !== undefined)) {
          await via(
            saveProfileTargetsAction({
              profileId: chosen.id,
              targetRoles: input.target_roles ?? preferences.targetRoles,
              salaryExpectationMin: input.salary_min === undefined ? preferences.salaryExpectationMin : input.salary_min,
              salaryExpectationTarget: input.salary_target === undefined ? preferences.salaryExpectationTarget : input.salary_target,
              salaryCurrency: input.salary_currency ?? preferences.salaryCurrency,
            }),
          );
          changed.push("targets");
        }
        if ([input.github_url, input.portfolio_url, input.notice_period, input.available_from, input.work_permit, input.driving_licence].some((value) => value !== undefined)) {
          await via(
            saveWorkDetails({
              githubUrl: input.github_url ?? preferences.githubUrl,
              portfolioUrl: input.portfolio_url ?? preferences.portfolioUrl,
              noticePeriod: input.notice_period ?? preferences.noticePeriod,
              availableFrom: input.available_from === undefined ? preferences.availableFrom : input.available_from,
              workPermit: {
                eu: input.work_permit?.eu ?? preferences.workPermit.eu,
                countries: input.work_permit?.countries ?? preferences.workPermit.countries,
                needsSponsorship: input.work_permit?.needs_sponsorship ?? preferences.workPermit.needsSponsorship,
              },
              drivingLicence: {
                held: input.driving_licence?.held === undefined ? preferences.drivingLicence.held : input.driving_licence.held,
                type: input.driving_licence?.type ?? preferences.drivingLicence.type,
              },
            }),
          );
          changed.push("work details");
        }
        if (input.levels) {
          await via(setProfileLevels({ profileId: chosen.id, levels: input.levels }));
          changed.push("levels");
        }
        if (input.workplace) {
          const { workplace } = await loadProfileWorkplace(chosen.id);
          const asked = input.workplace;
          await via(
            setProfileWorkplace({
              profileId: chosen.id,
              workplace: {
                modes: asked.modes ?? workplace.modes,
                radiusKm: asked.radius_km ?? workplace.radiusKm,
                otherPlaces: asked.other_places ?? workplace.otherPlaces,
                remoteOpenTo: asked.remote_open_to ?? workplace.remoteOpenTo,
                remoteCountries: asked.remote_countries ?? workplace.remoteCountries,
                relocate: asked.relocate ?? workplace.relocate,
                relocatePlaces: asked.relocate_places ?? workplace.relocatePlaces,
              },
            }),
          );
          changed.push("workplace");
        }
        if (changed.length === 0) throw new ToolError("Nothing to change: give at least one field.");
        return { profile: chosen.name, changed };
      }),
  );

  server.registerTool(
    "dossier_profile_settings_update",
    {
      title: "Change the profile's resume settings",
      description:
        "The profile's Base resume and photo: its theme (ids from dossier_settings_get group documents), its language, Fit to one page, the skills' order on tailored resumes, " +
        "which resume sections are off and their order; and, shared by every profile, the photo (a JPEG, PNG or WebP data URL) and whether it shows on resumes.",
      inputSchema: z.object({
        profile: profileInput,
        base_theme_id: z.string().min(1).max(100).optional(),
        resume_language: z
          .enum(DOCUMENT_LANGUAGES.map((language) => language.name) as [string, ...string[]])
          .nullable()
          .optional()
          .describe("The Base resume's language for headings and dates; null for English"),
        fit_to_one_page: z.boolean().optional(),
        skill_order: z.enum(["relevance", "manual"]).optional().describe("Tailored resumes put the most relevant skills first, or keep the order set in the profile"),
        resume_sections_off: z.array(z.string().max(100)).max(200).optional().describe(`Sections left off the resume: ${BUILT_IN_SECTIONS.join(", ")}, or custom:<section id>`),
        resume_section_order: z.array(z.string().max(100)).max(200).optional().describe("Section keys in the order they print"),
        photo: z.string().max(700_000).optional().describe("A new photo as a data URL (data:image/jpeg;base64,…), about 3:4"),
        photo_on_resumes: z.boolean().optional(),
        remove_photo: z.literal(true).optional().describe("Removes the photo"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    },
    async (input) =>
      tool("dossier_profile_settings_update", async () => {
        const chosen = await chooseProfile(input.profile);
        const profileId = chosen.id;
        const changed: string[] = [];
        if (input.base_theme_id !== undefined) {
          await via(setBaseTheme({ profileId, id: input.base_theme_id }));
          changed.push("base_theme_id");
        }
        if (input.resume_language !== undefined) {
          await via(setBaseResumeLanguage({ profileId, language: input.resume_language }));
          changed.push("resume_language");
        }
        if (input.fit_to_one_page !== undefined) {
          await via(setFitBaseResume({ profileId, fit: input.fit_to_one_page }));
          changed.push("fit_to_one_page");
        }
        if (input.skill_order !== undefined) {
          await via(setSkillOrder({ profileId, order: input.skill_order }));
          changed.push("skill_order");
        }
        if (input.resume_sections_off !== undefined || input.resume_section_order !== undefined) {
          const { resumeSections } = await loadProfileSettings(profileId);
          await via(saveResumeSections({ profileId, ...resumeSections, order: input.resume_section_order ?? resumeSections.order, off: input.resume_sections_off ?? resumeSections.off }));
          changed.push("resume_sections");
        }
        if (input.remove_photo) {
          await via(removePhoto({}));
          changed.push("photo removed");
        } else if (input.photo !== undefined) {
          const { photo } = await loadProfile(profileId);
          await via(savePhoto({ src: input.photo, onResumes: input.photo_on_resumes ?? photo?.onResumes ?? true }));
          changed.push("photo");
        } else if (input.photo_on_resumes !== undefined) {
          await via(setPhotoOnResumes({ onResumes: input.photo_on_resumes }));
          changed.push("photo_on_resumes");
        }
        if (changed.length === 0) throw new ToolError("Nothing to change: give at least one field.");
        return { profile: chosen.name, changed, settings: await profileSettingsView(profileId) };
      }),
  );

  // ─── Entries ────────────────────────────────────────────────────────────────

  const entryAnnotations = { readOnlyHint: false, destructiveHint: false, idempotentHint: false } as const;
  const idInput = (what: string) => id.optional().describe(`The ${what}'s id, to change it; leave out to add a new one`);

  server.registerTool(
    "dossier_profile_experience_save",
    {
      title: "Add or change a role",
      description:
        "Adds a role (work experience, or volunteering) to the profile, or changes one by id; fields not given stay as they are. bullets is one achievement a line. " +
        "attach_skills links skills by name (adding new ones to the profile); detach_skills unlinks them.",
      inputSchema: z.object({
        profile: profileInput,
        id: idInput("role"),
        role: z.string().max(200).optional().describe("Job title"),
        company: z.string().max(200).optional(),
        location: z.string().max(200).optional(),
        descriptor: z.string().max(300).optional().describe("One line about the company or the role"),
        bullets: z.string().max(10_000).optional().describe("What was done, one line each"),
        volunteering: z.boolean().optional().describe("Under Volunteering instead of Experience, and not counted as paid work"),
        ...dateInputs,
        attach_skills: skillNames.optional(),
        detach_skills: skillNames.optional(),
      }),
      annotations: entryAnnotations,
    },
    async (input) =>
      tool("dossier_profile_experience_save", async () => {
        const row = input.id
          ? await existing(prisma.experience.findUnique({ where: { id: input.id } }), "role")
          : await (async () => {
              const created = await via(createExperience({ profileId: (await chooseProfile(input.profile)).id, volunteering: input.volunteering ?? false }));
              return prisma.experience.findUniqueOrThrow({ where: { id: created.id } });
            })();
        await via(saveExperience({ ...row, ...given({ role: input.role, company: input.company, location: input.location, descriptor: input.descriptor, bullets: input.bullets }), ...datesFrom(input) }));
        if (input.volunteering !== undefined && input.volunteering !== row.volunteering) await via(setRoleVolunteering({ id: row.id, volunteering: input.volunteering }));
        await linkSkills(row.profileId, input.attach_skills, input.detach_skills, {
          add: (name) => via(attachNewSkill({ experienceId: row.id, name })),
          remove: (skillId) => via(setExperienceSkill({ experienceId: row.id, skillId, attached: false })),
        });
        const saved = await prisma.experience.findUniqueOrThrow({ where: { id: row.id }, include: { skills: { select: { skill: { select: { name: true } } } } } });
        return { added: !input.id, experience: { ...snake(saved, EXPERIENCE_KEYS), skills: skillNamesOf(saved.skills) } };
      }),
  );

  server.registerTool(
    "dossier_profile_education_save",
    {
      title: "Add or change education",
      description: "Adds a degree, course or school to the profile, or changes one by id; fields not given stay as they are.",
      inputSchema: z.object({
        profile: profileInput,
        id: idInput("education entry"),
        degree: z.string().max(200).optional(),
        school: z.string().max(200).optional(),
        notes: z.string().max(5000).optional().describe("Grades, thesis, honours; one line each"),
        ...dateInputs,
      }),
      annotations: entryAnnotations,
    },
    async (input) =>
      tool("dossier_profile_education_save", async () => {
        const row = input.id
          ? await existing(prisma.education.findUnique({ where: { id: input.id } }), "education entry")
          : await via(createEducation({ profileId: (await chooseProfile(input.profile)).id }));
        await via(saveEducation({ ...row, ...given({ degree: input.degree, school: input.school, notes: input.notes }), ...datesFrom(input) }));
        return { added: !input.id, education: snake(await prisma.education.findUniqueOrThrow({ where: { id: row.id } }), EDUCATION_KEYS) };
      }),
  );

  server.registerTool(
    "dossier_profile_project_save",
    {
      title: "Add or change a project",
      description: "Adds a project to the profile, or changes one by id; fields not given stay as they are. attach_skills and detach_skills link skills by name, as on a role.",
      inputSchema: z.object({
        profile: profileInput,
        id: idInput("project"),
        name: z.string().max(200).optional(),
        link: z.string().max(500).optional(),
        bullets: z.string().max(10_000).optional().describe("What was built, one line each"),
        ...dateInputs,
        attach_skills: skillNames.optional(),
        detach_skills: skillNames.optional(),
      }),
      annotations: entryAnnotations,
    },
    async (input) =>
      tool("dossier_profile_project_save", async () => {
        const row = input.id
          ? await existing(prisma.project.findUnique({ where: { id: input.id } }), "project")
          : await (async () => {
              const created = await via(createProject({ profileId: (await chooseProfile(input.profile)).id }));
              return prisma.project.findUniqueOrThrow({ where: { id: created.id } });
            })();
        await via(saveProject({ ...row, ...given({ name: input.name, link: input.link, bullets: input.bullets }), ...datesFrom(input) }));
        await linkSkills(row.profileId, input.attach_skills, input.detach_skills, {
          add: (name) => via(attachNewProjectSkill({ projectId: row.id, name })),
          remove: (skillId) => via(setProjectSkill({ projectId: row.id, skillId, attached: false })),
        });
        const saved = await prisma.project.findUniqueOrThrow({ where: { id: row.id }, include: { skills: { select: { skill: { select: { name: true } } } } } });
        return { added: !input.id, project: { ...snake(saved, PROJECT_KEYS), skills: skillNamesOf(saved.skills) } };
      }),
  );

  server.registerTool(
    "dossier_profile_skill_save",
    {
      title: "Add or change a skill",
      description:
        "Adds a skill to the profile by name (one that's there already, in any case, is changed instead), or changes one by id: its group (the line it prints under, e.g. 'Tools'; '' for none), " +
        "how well the user knows it and for how many years. Skills can't be renamed: delete and add.",
      inputSchema: z.object({
        profile: profileInput,
        id: idInput("skill"),
        name: z.string().trim().min(1).max(100).optional().describe("Needed to add one"),
        group: z.string().max(60).optional(),
        level: z.enum(SkillLevel).nullable().optional().describe("BEGINNER, INTERMEDIATE, ADVANCED or EXPERT; null for not said"),
        years: z.number().int().min(0).max(60).nullable().optional().describe("Years of use; null for not said"),
      }),
      annotations: entryAnnotations,
    },
    async (input) =>
      tool("dossier_profile_skill_save", async () => {
        let skillId = input.id;
        let added = false;
        if (skillId) {
          await existing(prisma.skill.findUnique({ where: { id: skillId } }), "skill");
          if (input.group !== undefined) await via(setSkillGroup({ id: skillId, group: input.group }));
        } else {
          if (!input.name) throw new ToolError("Give the skill's name to add it, or its id to change it.");
          const result = await via(addSkill({ profileId: (await chooseProfile(input.profile)).id, name: input.name, group: input.group ?? "" }));
          skillId = result.skill.id;
          added = result.added;
        }
        if (input.level !== undefined || input.years !== undefined) {
          const current = await prisma.skill.findUniqueOrThrow({ where: { id: skillId } });
          await via(setSkillLevel({ id: skillId, level: input.level === undefined ? current.level : input.level, years: input.years === undefined ? current.years : input.years }));
        }
        return { added, skill: snake(await prisma.skill.findUniqueOrThrow({ where: { id: skillId } }), SKILL_KEYS) };
      }),
  );

  server.registerTool(
    "dossier_profile_language_save",
    {
      title: "Add a language or change its level",
      description: "Adds a spoken language with its level, or changes the level of one that's there (by name). Languages are shared by every profile.",
      inputSchema: z.object({
        name: z.string().trim().min(1).max(100).describe("e.g. 'Spanish'"),
        level: z.enum(LanguageLevel).describe("NATIVE, or a CEFR level: C2, C1, B2, B1, A2, A1"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    },
    async ({ name, level }) => tool("dossier_profile_language_save", async () => via(addLanguage({ name, level }))),
  );

  server.registerTool(
    "dossier_profile_certification_save",
    {
      title: "Add or change a certification",
      description: "Adds a certification, or changes one by id; fields not given stay as they are. on_resumes false keeps it in the profile but off resumes.",
      inputSchema: z.object({
        profile: profileInput,
        id: idInput("certification"),
        name: z.string().max(300).optional(),
        issuer: z.string().max(200).optional(),
        year: year.describe("Year obtained"),
        month: month,
        expiry_year: year.describe("Year it runs out; null when it doesn't"),
        expiry_month: month,
        credential_id: z.string().max(200).optional(),
        link: z.string().max(500).optional().describe("Where to verify it"),
        on_resumes: z.boolean().optional(),
      }),
      annotations: entryAnnotations,
    },
    async (input) =>
      tool("dossier_profile_certification_save", async () => {
        const row = input.id
          ? await existing(prisma.certification.findUnique({ where: { id: input.id } }), "certification")
          : await via(createCertification({ profileId: (await chooseProfile(input.profile)).id }));
        await via(
          saveCertification({
            ...row,
            ...given({
              name: input.name,
              issuer: input.issuer,
              year: input.year,
              month: input.month,
              expiryYear: input.expiry_year,
              expiryMonth: input.expiry_month,
              credentialId: input.credential_id,
              link: input.link,
              onResumes: input.on_resumes,
            }),
          }),
        );
        return { added: !input.id, certification: snake(await prisma.certification.findUniqueOrThrow({ where: { id: row.id } }), CERTIFICATION_KEYS) };
      }),
  );

  server.registerTool(
    "dossier_profile_publication_save",
    {
      title: "Add or change a publication",
      description: "Adds a publication, or changes one by id. citation is the reference as it prints, with **bold** and *italic*.",
      inputSchema: z.object({
        profile: profileInput,
        id: idInput("publication"),
        citation: z.string().max(3000).optional(),
        link: z.string().max(500).optional(),
        on_resumes: z.boolean().optional(),
      }),
      annotations: entryAnnotations,
    },
    async (input) =>
      tool("dossier_profile_publication_save", async () => {
        const row = input.id
          ? await existing(prisma.publication.findUnique({ where: { id: input.id } }), "publication")
          : await via(createPublication({ profileId: (await chooseProfile(input.profile)).id }));
        await via(savePublication({ ...row, ...given({ citation: input.citation, link: input.link, onResumes: input.on_resumes }) }));
        return { added: !input.id, publication: snake(await prisma.publication.findUniqueOrThrow({ where: { id: row.id } }), PUBLICATION_KEYS) };
      }),
  );

  server.registerTool(
    "dossier_profile_reference_save",
    {
      title: "Add or change a reference",
      description: "Adds a reference (someone who vouches for the user), or changes one by id. Their contact details are personal data: only with the user's say-so.",
      inputSchema: z.object({
        profile: profileInput,
        id: idInput("reference"),
        name: z.string().max(200).optional(),
        relation: z.string().max(200).optional().describe("e.g. 'Former manager'"),
        company: z.string().max(200).optional(),
        email: z.string().max(320).optional(),
        phone: z.string().max(60).optional(),
      }),
      annotations: entryAnnotations,
    },
    async (input) =>
      tool("dossier_profile_reference_save", async () => {
        const row = input.id
          ? await existing(prisma.reference.findUnique({ where: { id: input.id } }), "reference")
          : await via(createReference({ profileId: (await chooseProfile(input.profile)).id }));
        await via(saveReference({ ...row, ...given({ name: input.name, relation: input.relation, company: input.company, email: input.email, phone: input.phone }) }));
        return { added: !input.id, reference: snake(await prisma.reference.findUniqueOrThrow({ where: { id: row.id } }), REFERENCE_KEYS) };
      }),
  );

  server.registerTool(
    "dossier_profile_custom_section_save",
    {
      title: "Add or change a custom section",
      description:
        "Adds a section of the user's own (Awards, Interests…) to the profile, or changes one by id: its title, format (ENTRIES like roles, LINES like publications, INLINE on one line) " +
        "and what it counts as when the profile is judged. Its items are saved with dossier_profile_custom_item_save.",
      inputSchema: z.object({
        profile: profileInput,
        id: idInput("section"),
        title: z.string().trim().min(1).max(100).optional().describe("Needed to add one"),
        format: z.enum(CustomSectionFormat).optional(),
        counts_as: z.enum(CustomSectionCountsAs).optional().describe("WORK_EXPERIENCE (its dates count as years of experience), EDUCATION or EXTRA_ACTIVITIES (the default)"),
      }),
      annotations: entryAnnotations,
    },
    async (input) =>
      tool("dossier_profile_custom_section_save", async () => {
        let sectionId = input.id;
        if (sectionId) {
          const row = await existing(prisma.customSection.findUnique({ where: { id: sectionId } }), "custom section");
          await via(saveCustomSection({ id: sectionId, title: input.title ?? row.title, format: input.format ?? row.format, countsAs: input.counts_as ?? row.countsAs }));
        } else {
          if (!input.title) throw new ToolError("Give the section a title to add it.");
          sectionId = await via(
            createCustomSection({ profileId: (await chooseProfile(input.profile)).id, title: input.title, format: input.format ?? "ENTRIES", countsAs: input.counts_as ?? "EXTRA_ACTIVITIES" }),
          );
        }
        const saved = await prisma.customSection.findUniqueOrThrow({ where: { id: sectionId } });
        return { added: !input.id, custom_section: { id: saved.id, title: saved.title, format: saved.format, counts_as: saved.countsAs } };
      }),
  );

  server.registerTool(
    "dossier_profile_custom_item_save",
    {
      title: "Add or change a custom section's item",
      description: "Adds an item to a custom section (section_id), at its end, or changes one by id; fields not given stay. Which fields print depends on the section's format.",
      inputSchema: z.object({
        section_id: id.optional().describe("The custom section to add to (needed to add)"),
        id: idInput("item"),
        title: z.string().max(3000).optional(),
        subtitle: z.string().max(300).optional().describe("Where, or with whom"),
        details: z.string().max(10_000).optional().describe("One line each"),
        link: z.string().max(500).optional(),
        on_resumes: z.boolean().optional(),
        ...dateInputs,
      }),
      annotations: entryAnnotations,
    },
    async (input) =>
      tool("dossier_profile_custom_item_save", async () => {
        let row;
        if (input.id) row = await existing(prisma.customItem.findUnique({ where: { id: input.id } }), "custom section item");
        else {
          if (!input.section_id) throw new ToolError("Give section_id to add an item, or id to change one.");
          await existing(prisma.customSection.findUnique({ where: { id: input.section_id } }), "custom section");
          const created = await via(createCustomItem({ sectionId: input.section_id, title: input.title ?? "" }));
          row = await prisma.customItem.findUniqueOrThrow({ where: { id: created.id } });
        }
        await via(saveCustomItem({ ...row, ...given({ title: input.title, subtitle: input.subtitle, details: input.details, link: input.link, onResumes: input.on_resumes }), ...datesFrom(input) }));
        return { added: !input.id, item: { ...snake(await prisma.customItem.findUniqueOrThrow({ where: { id: row.id } }), CUSTOM_ITEM_KEYS), section_id: row.sectionId } };
      }),
  );

  server.registerTool(
    "dossier_profile_fact_save",
    {
      title: "Add or change a fact about the user",
      description:
        "Facts about me: things the AI may use when writing (never printed on a document), shared by every profile. Adds one, or changes one by id. At most 50.",
      inputSchema: z.object({ id: idInput("fact"), text: z.string().trim().min(1).max(1000) }),
      annotations: entryAnnotations,
    },
    async ({ id: factId, text }) =>
      tool("dossier_profile_fact_save", async () => {
        let saved = factId;
        if (saved) await existing(prisma.fact.findFirst({ where: { id: saved, applicationId: null } }), "fact");
        else saved = (await via(createFact({ applicationId: null }))).id;
        await via(saveFact({ id: saved, text }));
        return { added: !factId, fact: { id: saved, text } };
      }),
  );

  // ─── Removing and ordering ──────────────────────────────────────────────────

  const removers = {
    experience: { what: "role", find: (entry: string) => prisma.experience.findUnique({ where: { id: entry } }), remove: (entry: string) => via(removeExperience({ id: entry })) },
    education: { what: "education entry", find: (entry: string) => prisma.education.findUnique({ where: { id: entry } }), remove: (entry: string) => via(removeEducation({ id: entry })) },
    project: { what: "project", find: (entry: string) => prisma.project.findUnique({ where: { id: entry } }), remove: (entry: string) => via(removeProject({ id: entry })) },
    skill: { what: "skill", find: (entry: string) => prisma.skill.findUnique({ where: { id: entry } }), remove: (entry: string) => via(removeSkill({ id: entry })) },
    language: { what: "language", find: (entry: string) => prisma.language.findUnique({ where: { id: entry } }), remove: (entry: string) => via(removeLanguage({ id: entry })) },
    certification: { what: "certification", find: (entry: string) => prisma.certification.findUnique({ where: { id: entry } }), remove: (entry: string) => via(removeCertification({ id: entry })) },
    publication: { what: "publication", find: (entry: string) => prisma.publication.findUnique({ where: { id: entry } }), remove: (entry: string) => via(removePublication({ id: entry })) },
    reference: { what: "reference", find: (entry: string) => prisma.reference.findUnique({ where: { id: entry } }), remove: (entry: string) => via(removeReference({ id: entry })) },
    custom_section: { what: "custom section", find: (entry: string) => prisma.customSection.findUnique({ where: { id: entry } }), remove: (entry: string) => via(deleteCustomSection({ id: entry })) },
    custom_item: { what: "custom section item", find: (entry: string) => prisma.customItem.findUnique({ where: { id: entry } }), remove: (entry: string) => via(removeCustomItem({ id: entry })) },
    fact: { what: "fact", find: (entry: string) => prisma.fact.findFirst({ where: { id: entry, applicationId: null } }), remove: (entry: string) => via(removeFact({ id: entry })) },
  };
  const removable = Object.keys(removers) as [keyof typeof removers, ...(keyof typeof removers)[]];

  server.registerTool(
    "dossier_profile_entry_delete",
    {
      title: "Delete an entry from the profile",
      description:
        "Deletes one entry by its section and id: a role, education, project, skill (unlinked from every role), language, certification, publication, reference, custom section (with its items), custom section item or fact. " +
        "Resumes already tailored keep their copy. Needs confirm: true, after asking the user.",
      inputSchema: z.object({ section: z.enum(removable), id, confirm }),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    },
    async ({ section, id: entryId }) =>
      tool("dossier_profile_entry_delete", async () => {
        const remover = removers[section];
        await existing(remover.find(entryId) as Promise<object | null>, remover.what);
        await remover.remove(entryId);
        return { deleted: { section, id: entryId } };
      }),
  );

  server.registerTool(
    "dossier_profile_reorder",
    {
      title: "Reorder a profile section",
      description:
        "Sets the order of a section by hand: ids lists every entry of the section, in the new order (as dossier_profile_get lists them). " +
        "For experience, projects and education, by_date: true goes back to newest first. Skills set by hand also keep that order on tailored resumes. custom_item needs section_id.",
      inputSchema: z.object({
        profile: profileInput,
        section: z.enum(["experience", "project", "education", "certification", "publication", "skill", "custom_item"]),
        ids: z.array(id).max(500).optional(),
        by_date: z.literal(true).optional(),
        section_id: id.optional().describe("The custom section, for custom_item"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    },
    async ({ profile, section, ids, by_date, section_id }) =>
      tool("dossier_profile_reorder", async () => {
        const profileId = (await chooseProfile(profile)).id;
        if (by_date) {
          if (section !== "experience" && section !== "project" && section !== "education") throw new ToolError("Only experience, project and education go by date.");
          return { section, order: "date", ids: await via(sortEntriesByDate({ profileId, section })) };
        }
        if (!ids) throw new ToolError("Give ids, every entry of the section in the new order, or by_date: true.");
        if (section === "experience" || section === "project" || section === "education") await via(reorderEntries({ profileId, section, ids }));
        else if (section === "certification") await via(reorderCertifications({ profileId, ids }));
        else if (section === "publication") await via(reorderPublications({ profileId, ids }));
        else if (section === "skill") await via(reorderSkills({ profileId, ids }));
        else {
          if (!section_id) throw new ToolError("Give section_id for a custom section's items.");
          await via(reorderCustomItems({ sectionId: section_id, ids }));
        }
        return { section, order: "manual", ids };
      }),
  );
}

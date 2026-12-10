import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { loadProfile } from "@/lib/profile-data";
import { loadProfileLevels, loadProfileSettings, loadProfileWorkplace, openProfileId } from "@/lib/profiles";
import { saveSettings } from "@/lib/settings-data";
import { createTestClient, resetDatabase, TEST_PROFILE_ID } from "@/test/db";

import { seedBuiltIns } from "../../../prisma/seed/built-ins";

// (Xperia fork) The profile tools, called through /api/mcp as an agent behind
// the homeserver gateway calls them, against the test database: every
// section read and changed through the Profile page's own actions.

const db = vi.hoisted(() => ({ client: undefined as ReturnType<typeof createTestClient> | undefined }));
vi.mock("@/lib/prisma", async () => {
  const { createTestClient } = await import("@/test/db");
  db.client = createTestClient();
  return { prisma: db.client };
});
vi.mock("@/lib/env", () => ({ env: { DOSSIER_SECRET: "s".repeat(40), DOSSIER_PASSWORD: "argon2id:m=19456,t=2,p=1:c2FsdA:aGFzaA" } }));
vi.mock("@/lib/auth/session", () => ({ getSession: async () => null }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { POST } from "@/app/api/mcp/route";

const prisma = () => db.client!;
const KEY = "g".repeat(64);

// An answer's JSON, which the tests read by the names each tool documents.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = Record<string, any>;

async function tool(name: string, args: Record<string, unknown> = {}): Promise<{ isError: boolean; text: string; json: Json }> {
  const response = await POST(
    new Request("https://dossier.example/api/mcp", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "mcp-protocol-version": "2025-06-18",
        "x-auth-user": "ana",
        "x-hs-proxy-key": KEY,
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
    }),
  );
  const body = await response.text();
  const data = body.trimStart().startsWith("{") ? body : body.split("\n").find((line) => line.startsWith("data: "))!.slice("data: ".length);
  const { result, error } = JSON.parse(data);
  if (error) return { isError: true, text: JSON.stringify(error), json: {} };
  const text: string = result.content?.[0]?.text ?? "";
  let json = {};
  try {
    json = JSON.parse(text);
  } catch {
    // An error's message.
  }
  return { isError: result.isError ?? false, text, json };
}

beforeEach(async () => {
  vi.stubEnv("DOSSIER_TRUST_PROXY_AUTH", "1");
  vi.stubEnv("DOSSIER_PROXY_SECRET", KEY);
  await resetDatabase(prisma());
  await seedBuiltIns(prisma());
  await saveSettings({ connectorEnabledAt: "2026-12-01T09:00:00.000Z" });
});
afterEach(() => vi.unstubAllEnvs());
afterAll(() => prisma().$disconnect());

describe("dossier_profile_get and dossier_profile_basics_update", () => {
  it("changes only the basics given and reads them back, contact details included", async () => {
    const saved = await tool("dossier_profile_basics_update", { name: "Ana Test", email: "ana@example.test", city: "Madrid", headline: "Designer", date_of_birth: "1990-05-01" });
    expect(saved).toMatchObject({ isError: false, json: { profile: "My profile", changed: expect.arrayContaining(["name", "email", "city", "headline", "dob"]) } });
    await tool("dossier_profile_basics_update", { phone: "+34 600 000 000" });
    const { json } = await tool("dossier_profile_get", { section: "basics" });
    expect(json.basics).toMatchObject({ name: "Ana Test", email: "ana@example.test", city: "Madrid", headline: "Designer", phone: "+34 600 000 000", date_of_birth: "1990-05-01", show_age: false });
    expect(json.photo).toEqual({ has_photo: false, on_resumes: null });
    expect(json).not.toHaveProperty("experience");
    expect((await tool("dossier_profile_basics_update", { date_of_birth: "01/05/1990" })).isError).toBe(true);
    expect((await tool("dossier_profile_get", { profile: "Nobody" })).text).toContain("My profile");
  });
});

describe("dossier_profile_preferences_update", () => {
  it("saves targets, work details, levels and workplace, each through its action", async () => {
    const { isError, json } = await tool("dossier_profile_preferences_update", {
      target_roles: ["Product designer", "product designer", "UX lead"],
      salary_min: 40000,
      salary_target: 50000,
      salary_currency: "eur",
      notice_period: "1 month",
      available_from: "2027-01-15",
      github_url: "github.com/ana",
      work_permit: { eu: true },
      driving_licence: { held: true, type: "B" },
      levels: { from: "senior", to: "mid" },
      workplace: { modes: ["REMOTE"], remote_open_to: "anywhere" },
    });
    expect(isError).toBe(false);
    expect(json.changed).toEqual(["targets", "work details", "levels", "workplace"]);
    const { preferences } = await loadProfile(TEST_PROFILE_ID);
    expect(preferences).toMatchObject({
      // The same role twice is kept once, as the Profile page keeps it.
      targetRoles: ["product designer", "UX lead"],
      salaryExpectationMin: 40000,
      salaryCurrency: "EUR",
      noticePeriod: "1 month",
      availableFrom: "2027-01-15",
      githubUrl: "https://github.com/ana",
      workPermit: { eu: true, countries: [], needsSponsorship: false },
      drivingLicence: { held: true, type: "B" },
    });
    expect(await loadProfileLevels(TEST_PROFILE_ID)).toEqual({ from: "mid", to: "senior" });
    expect((await loadProfileWorkplace(TEST_PROFILE_ID)).workplace).toMatchObject({ modes: ["REMOTE"], remoteOpenTo: "anywhere", radiusKm: 50 });
    const read = await tool("dossier_profile_get", { section: "preferences" });
    expect(read.json.preferences).toMatchObject({ salary_min: 40000, salary_target: 50000, levels: { from: "mid", to: "senior" }, workplace: { modes: ["REMOTE"] } });

    const refused = await tool("dossier_profile_preferences_update", { salary_target: 30000 });
    expect(refused.isError).toBe(true);
    expect(refused.text).toContain("least you'd take");
    expect((await tool("dossier_profile_preferences_update", { salary_currency: "euro" })).isError).toBe(true);
    expect((await tool("dossier_profile_preferences_update", {})).isError).toBe(true);
  });
});

describe("profile entries", () => {
  it("adds and changes a role with its skills, deletes it only when confirmed, and says when an id isn't there", async () => {
    const added = await tool("dossier_profile_experience_save", { role: "Designer", company: "Acme", start_year: 2020, start_month: 3, current: true, bullets: "Did things", attach_skills: ["Figma", "Sketch"] });
    expect(added.isError).toBe(false);
    expect(added.json).toMatchObject({ added: true, experience: { role: "Designer", company: "Acme", start_year: 2020, current: true, skills: expect.arrayContaining(["Figma", "Sketch"]) } });
    const id = added.json.experience.id;
    const changed = await tool("dossier_profile_experience_save", { id, company: "Acme Inc.", detach_skills: ["sketch"], volunteering: true });
    expect(changed.json.experience).toMatchObject({ role: "Designer", company: "Acme Inc.", bullets: "Did things", volunteering: true, skills: ["Figma"] });
    expect((await tool("dossier_profile_experience_save", { id: "missing", role: "X" })).isError).toBe(true);
    expect((await tool("dossier_profile_experience_save", { start_month: 13 })).isError).toBe(true);

    expect((await tool("dossier_profile_entry_delete", { section: "experience", id })).isError).toBe(true);
    expect((await tool("dossier_profile_entry_delete", { section: "experience", id, confirm: false })).isError).toBe(true);
    expect(await prisma().experience.count()).toBe(1);
    expect((await tool("dossier_profile_entry_delete", { section: "experience", id, confirm: true })).json).toEqual({ deleted: { section: "experience", id } });
    expect(await prisma().experience.count()).toBe(0);
    expect((await tool("dossier_profile_entry_delete", { section: "experience", id, confirm: true })).isError).toBe(true);
  });

  it("saves every other section through its own action", async () => {
    const education = await tool("dossier_profile_education_save", { degree: "BA Design", school: "UCM", end_year: 2015 });
    expect(education.json.education).toMatchObject({ degree: "BA Design", school: "UCM", end_year: 2015 });
    const project = await tool("dossier_profile_project_save", { name: "Portfolio", link: "https://example.test", attach_skills: ["React"] });
    expect(project.json.project).toMatchObject({ name: "Portfolio", skills: ["React"] });
    const skill = await tool("dossier_profile_skill_save", { name: "TypeScript", group: "Languages", level: "ADVANCED", years: 4 });
    expect(skill.json).toMatchObject({ added: true, skill: { name: "TypeScript", group: "Languages", level: "ADVANCED", years: 4 } });
    expect((await tool("dossier_profile_skill_save", { id: skill.json.skill.id, years: 5 })).json.skill).toMatchObject({ level: "ADVANCED", years: 5 });
    expect((await tool("dossier_profile_skill_save", { name: "typescript" })).json.added).toBe(false);
    expect((await tool("dossier_profile_skill_save", { level: "GURU", name: "x" })).isError).toBe(true);
    expect((await tool("dossier_profile_language_save", { name: "Spanish", level: "NATIVE" })).json).toMatchObject({ added: true, language: { name: "Spanish", level: "NATIVE" } });
    expect((await tool("dossier_profile_language_save", { name: "Spanish", level: "C1" })).json).toMatchObject({ added: false, language: { level: "C1" } });
    const cert = await tool("dossier_profile_certification_save", { name: "PSM I", issuer: "Scrum.org", year: 2021, on_resumes: false });
    expect(cert.json.certification).toMatchObject({ name: "PSM I", issuer: "Scrum.org", year: 2021, on_resumes: false });
    expect((await tool("dossier_profile_publication_save", { citation: "**Ana**. A paper." })).json.publication).toMatchObject({ citation: "**Ana**. A paper.", on_resumes: true });
    expect((await tool("dossier_profile_reference_save", { name: "Bob", relation: "Manager" })).json.reference).toMatchObject({ name: "Bob", relation: "Manager" });
    const section = await tool("dossier_profile_custom_section_save", { title: "Awards", format: "LINES" });
    expect(section.json.custom_section).toMatchObject({ title: "Awards", format: "LINES", counts_as: "EXTRA_ACTIVITIES" });
    expect((await tool("dossier_profile_custom_section_save", { id: section.json.custom_section.id, counts_as: "EDUCATION" })).json.custom_section).toMatchObject({ title: "Awards", counts_as: "EDUCATION" });
    const item = await tool("dossier_profile_custom_item_save", { section_id: section.json.custom_section.id, title: "Best design 2024", end_year: 2024 });
    expect(item.json.item).toMatchObject({ title: "Best design 2024", end_year: 2024, section_id: section.json.custom_section.id });
    expect((await tool("dossier_profile_custom_item_save", { title: "No section" })).isError).toBe(true);
    const fact = await tool("dossier_profile_fact_save", { text: "Prefers small teams" });
    expect(fact.json).toMatchObject({ added: true, fact: { text: "Prefers small teams" } });

    const { json } = await tool("dossier_profile_get");
    expect(json.education.items).toHaveLength(1);
    expect(json.projects.items[0]).toMatchObject({ name: "Portfolio", skills: ["React"] });
    expect(json.skills.total).toBe(2);
    expect(json.languages.items).toEqual([expect.objectContaining({ name: "Spanish", level: "C1" })]);
    expect(json.custom_sections.items[0].items[0]).toMatchObject({ title: "Best design 2024" });
    expect(json.facts.items).toEqual([expect.objectContaining({ text: "Prefers small teams" })]);

    // Deleting a section takes its items; a fact of an application isn't the profile's.
    expect((await tool("dossier_profile_entry_delete", { section: "custom_section", id: section.json.custom_section.id, confirm: true })).isError).toBe(false);
    expect(await prisma().customItem.count()).toBe(0);
    expect((await tool("dossier_profile_entry_delete", { section: "fact", id: fact.json.fact.id, confirm: true })).isError).toBe(false);
    expect((await tool("dossier_profile_entry_delete", { section: "language", id: json.languages.items[0].id, confirm: true })).isError).toBe(false);
  });

  it("reorders a section by hand or by date, and pages long lists", async () => {
    const ids: string[] = [];
    for (const year of [2018, 2020, 2022]) ids.push((await tool("dossier_profile_experience_save", { role: `Role ${year}`, start_year: year })).json.experience.id);
    expect((await tool("dossier_profile_get", { section: "experience" })).json.experience.items.map((entry: { id: string }) => entry.id)).toEqual([...ids].reverse());
    expect((await tool("dossier_profile_reorder", { section: "experience", ids })).isError).toBe(false);
    expect((await loadProfileSettings(TEST_PROFILE_ID)).experienceOrder).toBe("manual");
    const paged = await tool("dossier_profile_get", { section: "experience", limit: 2 });
    expect(paged.json.experience).toMatchObject({ total: 3, offset: 0, next_offset: 2 });
    expect(paged.json.experience.items.map((entry: { id: string }) => entry.id)).toEqual(ids.slice(0, 2));
    expect((await tool("dossier_profile_get", { section: "experience", offset: 2, limit: 2 })).json.experience).toMatchObject({ next_offset: null, items: [{ id: ids[2] }] });
    // Not every entry: the list changed in the meantime.
    expect((await tool("dossier_profile_reorder", { section: "experience", ids: ids.slice(1) })).isError).toBe(true);
    expect((await tool("dossier_profile_reorder", { section: "experience", by_date: true })).json).toMatchObject({ order: "date", ids: [...ids].reverse() });
    expect((await tool("dossier_profile_reorder", { section: "certification", by_date: true })).isError).toBe(true);
  });
});

describe("dossier_profile_settings_update", () => {
  it("changes the Base resume's theme, language, fit and sections", async () => {
    const { json, isError } = await tool("dossier_profile_settings_update", { base_theme_id: "editorial", resume_language: "Spanish", fit_to_one_page: true, resume_sections_off: ["references"], photo_on_resumes: false });
    expect(isError).toBe(false);
    expect(json.settings).toMatchObject({ base_theme_id: "editorial", resume_language: "Spanish", fit_to_one_page: true, resume_sections: { off: ["references"] } });
    expect((await tool("dossier_profile_settings_update", { base_theme_id: "no-such-theme" })).isError).toBe(true);
    expect((await tool("dossier_profile_settings_update", { resume_language: "Klingon" })).isError).toBe(true);
    expect((await tool("dossier_profile_settings_update", { photo: "https://example.test/me.jpg" })).isError).toBe(true);
  });
});

describe("dossier_profiles_*", () => {
  it("creates, copies, renames, switches and deletes profiles, the last one never", async () => {
    await tool("dossier_profile_skill_save", { name: "Figma" });
    expect((await tool("dossier_profiles_create", { name: "Research" })).isError).toBe(true);
    const created = await tool("dossier_profiles_create", { name: "Research", levels: { from: "junior", to: "mid" } });
    expect(created.isError).toBe(false);
    const copy = await tool("dossier_profiles_create", { name: "Design copy", copy_from: "My profile" });
    expect(copy.json).toMatchObject({ name: "Design copy", copied_from: "My profile" });
    expect(await prisma().skill.count({ where: { profileId: copy.json.id } })).toBe(1);
    expect(await openProfileId()).toBe(copy.json.id);

    const listed = await tool("dossier_profiles_list");
    expect(listed.json.profiles.map((profile: { name: string }) => profile.name)).toEqual(["My profile", "Research", "Design copy"]);
    expect(listed.json.profiles[2]).toMatchObject({ open: true, first: false });

    expect((await tool("dossier_profiles_rename", { profile: "Research", name: "UX research" })).json).toMatchObject({ name: "UX research" });
    expect((await tool("dossier_profiles_switch", { profile: "UX research" })).json.open_profile).toMatchObject({ name: "UX research" });
    // The open profile is where tools without a profile go.
    await tool("dossier_profile_skill_save", { name: "Interviews" });
    expect(await prisma().skill.count({ where: { profileId: created.json.id } })).toBe(1);

    expect((await tool("dossier_profiles_delete", { profile: "Design copy" })).isError).toBe(true);
    expect((await tool("dossier_profiles_delete", { profile: "Design copy", confirm: true })).json).toMatchObject({ deleted: "Design copy" });
    await tool("dossier_profiles_delete", { profile: "UX research", confirm: true });
    const last = await tool("dossier_profiles_delete", { profile: "My profile", confirm: true });
    expect(last.isError).toBe(true);
    expect(last.text).toContain("only profile");
  });
});

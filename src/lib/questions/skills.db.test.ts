import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { saveProfileSettings } from "@/lib/profiles";
import { createTestClient, resetDatabase, TEST_PROFILE_ID } from "@/test/db";

import { askAboutRepeatedSkills } from "./skills";
import { openQuestions } from "./store";

vi.mock("@/lib/env", () => ({ env: { DOSSIER_SECRET: "s".repeat(32) } }));
const db = vi.hoisted(() => ({ client: undefined as ReturnType<typeof createTestClient> | undefined }));
vi.mock("@/lib/prisma", async () => {
  const { createTestClient } = await import("@/test/db");
  db.client = createTestClient();
  return { prisma: db.client };
});
const prisma = () => db.client!;

beforeEach(() => resetDatabase(prisma()));
afterAll(() => prisma().$disconnect());

const now = new Date("2026-12-17T10:00:00.000Z");
let made = 0;
/** Saved postings that ask for `skill`, scored for the profile: `gaps` didn't find it there, `covered` did. */
async function asking(skill: string, gaps: number, covered = 0) {
  for (let index = 0; index < gaps + covered; index++) {
    const externalId = `p${++made}`;
    await prisma().posting.create({ data: { source: "JSEARCH", externalId, company: `Company ${externalId}`, savedAt: now } });
    await prisma().postingScore.create({
      data: {
        source: "JSEARCH", externalId, profileId: TEST_PROFILE_ID, score: 70, reasons: [], redFlags: [], scoredWith: "score-posting@5", updatedAt: now,
        breakdown: { factors: [], cap: null, requirements: [{ text: skill, mustHave: true, covered: index >= gaps, evidence: null, skill }] },
      },
    });
  }
}
const skills = async () => (await openQuestions()).map((question) => question.data.skill);

describe("askAboutRepeatedSkills (Xperia fork)", () => {
  it("asks about what three postings or more ask for and the profile doesn't mention, once", async () => {
    await asking("Docker", 3);
    await asking("Terraform", 2);
    expect(await askAboutRepeatedSkills(TEST_PROFILE_ID, now)).toBe(1);
    expect(await openQuestions()).toEqual([
      {
        id: expect.any(String), key: "skill:docker", kind: "skill", applicationId: null, text: "¿Tienes experiencia con Docker?",
        why: expect.stringMatching(/^Lo piden 3 ofertas \(Company p\d+, Company p\d+, Company p\d+\) y tu perfil no lo menciona\. Eso no significa que no lo tengas/),
        data: { skill: "Docker", profileId: TEST_PROFILE_ID, companies: [expect.any(String), expect.any(String), expect.any(String)], count: 3 },
      },
    ]);
    expect(await askAboutRepeatedSkills(TEST_PROFILE_ID, now)).toBe(0);
    await prisma().question.updateMany({ data: { status: "dismissed", contentEnc: null } });
    expect(await askAboutRepeatedSkills(TEST_PROFILE_ID, now)).toBe(0);
    expect(await skills()).toEqual([]);
  });

  it("keeps at most three waiting, the most asked for first", async () => {
    await asking("Docker", 3);
    await asking("Terraform", 5);
    await asking("Airflow", 4);
    await asking("dbt", 6);
    expect(await askAboutRepeatedSkills(TEST_PROFILE_ID, now)).toBe(3);
    expect((await skills()).toSorted()).toEqual(["Airflow", "Terraform", "dbt"]);
    await prisma().question.updateMany({ where: { key: "skill:dbt" }, data: { status: "answered", level: "job" } });
    expect(await askAboutRepeatedSkills(TEST_PROFILE_ID, now)).toBe(1);
    expect(await skills()).toContain("Docker");
  });

  it("leaves alone what the profile shows, a fact mentions, the user said they lack, languages and traits", async () => {
    await prisma().skill.create({ data: { profileId: TEST_PROFILE_ID, name: "K8s" } });
    await prisma().fact.create({ data: { text: "No experience with Terraform." } });
    await prisma().experience.create({ data: { profileId: TEST_PROFILE_ID, role: "Analyst", bullets: "Scheduled it all in Airflow" } });
    await saveProfileSettings(TEST_PROFILE_ID, { gapsDismissed: ["docker"] });
    for (const skill of ["Kubernetes", "Terraform", "Airflow", "Docker", "German", "Trabajo en equipo"]) await asking(skill, 3);
    // Most scores found it: the profile shows it in some other words.
    await asking("Data modelling", 3, 4);
    expect(await askAboutRepeatedSkills(TEST_PROFILE_ID, now)).toBe(0);
  });

  it("takes back one the profile answers by now, and makes room with it", async () => {
    for (const skill of ["Docker", "Terraform", "Airflow", "dbt"]) await asking(skill, skill === "dbt" ? 3 : 4);
    await askAboutRepeatedSkills(TEST_PROFILE_ID, now);
    await prisma().skill.create({ data: { profileId: TEST_PROFILE_ID, name: "docker" } });
    expect(await askAboutRepeatedSkills(TEST_PROFILE_ID, now)).toBe(1);
    expect((await skills()).toSorted()).toEqual(["Airflow", "Terraform", "dbt"]);
    expect(await prisma().question.findUniqueOrThrow({ where: { key: "skill:docker" } })).toMatchObject({ status: "dismissed", contentEnc: null });
  });
});

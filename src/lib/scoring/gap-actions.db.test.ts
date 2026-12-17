import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { ask } from "@/lib/questions/store";
import { skillFactText } from "@/lib/questions/types";
import { createTestClient, resetDatabase, TEST_PROFILE_ID } from "@/test/db";

import { answerGap } from "./gap-actions";

const db = vi.hoisted(() => ({ client: undefined as ReturnType<typeof createTestClient> | undefined }));
vi.mock("@/lib/prisma", async () => {
  const { createTestClient } = await import("@/test/db");
  db.client = createTestClient();
  return { prisma: db.client };
});
vi.mock("@/lib/env", () => ({ env: { DOSSIER_SECRET: "s".repeat(40) } }));
vi.mock("@/lib/auth/session", () => ({ getSession: async () => ({ persistent: false }) }));

const prisma = () => db.client!;
const answer = { profileId: TEST_PROFILE_ID, skill: "Docker Compose", level: "poc" as const, detail: "A demo", addSkill: false };
const facts = async () => (await prisma().fact.findMany({ where: { applicationId: null } })).map((fact) => fact.text);
const question = () => prisma().question.findUniqueOrThrow({ where: { key: "skill:docker compose" } });

beforeEach(() => resetDatabase(prisma()));
afterAll(() => prisma().$disconnect());

describe("answering a gap from a posting's fit (Xperia fork)", () => {
  it("saves the fact the form showed, as the answer to the skill's one question", async () => {
    expect(await answerGap(answer)).toMatchObject({ ok: true, toast: expect.stringContaining("Score the posting again") });
    expect(await facts()).toEqual([skillFactText("Docker Compose", "poc", "A demo")]);
    const asked = await question();
    expect(asked).toMatchObject({ kind: "skill", status: "answered", level: "poc" });
    expect(asked.contentEnc).not.toMatch(/Docker|demo/);

    // Answered again, it's the same question and the same fact.
    expect(await answerGap({ ...answer, level: "job", detail: "", addSkill: true })).toMatchObject({ ok: true });
    expect(await facts()).toEqual([skillFactText("Docker Compose", "job", "")]);
    expect((await question()).id).toBe(asked.id);
    expect(await prisma().skill.count({ where: { profileId: TEST_PROFILE_ID, name: "Docker Compose" } })).toBe(1);
  });

  it("adds the skill to the profile whose fit it was answered from, whichever profile asked first", async () => {
    const other = await prisma().profile.create({ data: { name: "Other" } });
    await ask({ key: "skill:docker compose", kind: "skill", text: "Have you used Docker Compose?", data: { skill: "Docker Compose", profileId: other.id } });
    expect(await answerGap({ ...answer, addSkill: true })).toMatchObject({ ok: true });
    expect(await prisma().skill.count({ where: { profileId: TEST_PROFILE_ID, name: "Docker Compose" } })).toBe(1);
    expect(await prisma().skill.count({ where: { profileId: other.id } })).toBe(0);
  });

  it("adds no skill without knowing to which profile", async () => {
    await answerGap({ ...answer, profileId: null, addSkill: true });
    expect(await prisma().skill.count({ where: { name: "Docker Compose" } })).toBe(0);
  });

  it("takes an answer to what the user didn't want to be asked, since now they say it", async () => {
    await prisma().question.create({ data: { key: "skill:docker compose", kind: "skill", status: "dismissed" } });
    expect(await answerGap(answer)).toMatchObject({ ok: true });
    expect(await question()).toMatchObject({ status: "answered" });
  });

  it("refuses an answer that isn't one", async () => {
    expect(await answerGap({ ...answer, skill: " " })).toMatchObject({ ok: false });
    expect(await answerGap({ ...answer, level: "yes" as "poc" })).toMatchObject({ ok: false });
    expect(await prisma().question.count()).toBe(0);
  });
});

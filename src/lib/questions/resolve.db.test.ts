import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { Unit } from "@/lib/application-data";
import type { PreparedAnswer } from "@/lib/preparation/types";
import { saveAnswers } from "@/lib/preparation/store";
import { loadFactTexts } from "@/lib/profile-data";
import { loadProfileSettings } from "@/lib/profiles";
import { createTestClient, resetDatabase, TEST_PROFILE_ID } from "@/test/db";

import { answerDoubt, dismissDoubt } from "./actions";
import { ask, formQuestionKey, openContent, openQuestions, rememberedAnswer, unitTextHash } from "./store";
import { skillFactText, type AnswerLevel, type QuestionData } from "./types";

vi.mock("@/lib/env", () => ({ env: { DOSSIER_SECRET: "s".repeat(32) } }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ getSession: async () => ({ persistent: false, issuedAt: new Date(), expiresAt: new Date(Date.now() + 60_000) }) }));
const db = vi.hoisted(() => ({ client: undefined as ReturnType<typeof createTestClient> | undefined }));
vi.mock("@/lib/prisma", async () => {
  const { createTestClient } = await import("@/test/db");
  db.client = createTestClient();
  return { prisma: db.client };
});
const prisma = () => db.client!;

beforeEach(() => resetDatabase(prisma()));
afterAll(() => prisma().$disconnect());

const answer = (id: string, level: AnswerLevel, over: Partial<Parameters<typeof answerDoubt>[0]> = {}) => answerDoubt({ id, level, text: "", factText: null, saveAs: null, addSkill: false, ...over });
const facts = async (applicationId: string | null = null) => (await prisma().fact.findMany({ where: { applicationId }, orderBy: { sort: "asc" } })).map((fact) => fact.text);
const row = (key: string) => prisma().question.findUniqueOrThrow({ where: { key } });
const done = { ok: true, data: null };

describe("a skill", () => {
  const asked = async () => {
    await ask({ key: "skill:docker", kind: "skill", text: "Docker?", data: { skill: "Docker", profileId: TEST_PROFILE_ID } });
    return (await row("skill:docker")).id;
  };

  it.each(["job", "personal", "poc", "none"] as const)("keeps “%s” as the fact the user saw, shared by every profile", async (level) => {
    const id = await asked();
    const factText = skillFactText("Docker", level, "Two services.");
    expect(await answer(id, level, { text: "Two services.", factText })).toEqual(done);
    expect(await facts()).toEqual([factText]);
    const stored = await row("skill:docker");
    expect(stored).toMatchObject({ status: "answered", level, answeredAt: expect.any(Date) });
    expect((await prisma().fact.findFirstOrThrow()).id).toBe(stored.factId);
    expect((await loadProfileSettings(TEST_PROFILE_ID)).gapsDismissed).toEqual(level === "none" ? ["docker"] : []);
    expect(await prisma().skill.count()).toBe(0);
    // Not asked again, whatever the answer.
    await asked();
    expect(await openQuestions()).toEqual([]);
    expect(JSON.stringify(await prisma().$queryRaw`SELECT "contentEnc" FROM "Question"`)).not.toContain("Two services");
    // (Xperia fork) What the user said lives in the fact: the question doesn't keep it, even encrypted.
    expect(openContent(stored.contentEnc)).toMatchObject({ answer: "", data: { skill: "Docker" } });
  });

  it("changes the same fact when it's answered again, and brings the skill back from what they lack", async () => {
    const id = await asked();
    await answer(id, "none", { factText: skillFactText("Docker", "none", "") });
    await answer(id, "job", { factText: skillFactText("Docker", "job", ""), addSkill: true });
    expect(await facts()).toEqual(["Docker: used in a job."]);
    expect((await loadProfileSettings(TEST_PROFILE_ID)).gapsDismissed).toEqual([]);
    expect((await prisma().skill.findMany()).map((skill) => [skill.profileId, skill.name])).toEqual([[TEST_PROFILE_ID, "Docker"]]);
  });

  it("saves no fact the user didn't see, and never adds a skill they lack", async () => {
    const id = await asked();
    expect(await answer(id, "none", { addSkill: true })).toEqual(done);
    expect(await facts()).toEqual([]);
    expect(await prisma().skill.count()).toBe(0);
  });

  it("says so when the profile has 50 facts, and leaves the question open", async () => {
    const id = await asked();
    await prisma().fact.createMany({ data: Array.from({ length: 50 }, (_, index) => ({ text: `Fact ${index}`, sort: index })) });
    expect(await answer(id, "job", { factText: "Docker: used in a job." })).toEqual({ ok: false, error: "Your profile has 50 facts already. Remove one you no longer need first." });
    expect((await row("skill:docker")).status).toBe("open");
  });

  it("takes only its own answers, and none once it's dismissed", async () => {
    const id = await asked();
    expect(await answer(id, "yes")).toMatchObject({ ok: false });
    expect(await dismissDoubt({ id })).toEqual(done);
    expect(await row("skill:docker")).toMatchObject({ status: "dismissed", contentEnc: null });
    expect(await answer(id, "job")).toMatchObject({ ok: false, error: expect.stringContaining("no longer there") });
    expect(await dismissDoubt({ id })).toMatchObject({ ok: false });
  });
});

describe("a claim in a document", () => {
  const summary: Unit = { id: "summary", label: "Summary", text: "I know Python. I built tools in Angular.", unverified: ["Angular"], unsupported: ["Angular"] };
  const role: Unit = { id: "experience:e1", label: "Norte role", text: "Built tools in Angular" };
  const without = "I know Python.";

  beforeEach(async () => {
    await prisma().application.create({
      data: {
        id: "app-1", company: "Finch", postingText: "Angular.", preparation: { create: { stage: "needs-you", formSource: "BROWSER" } },
        extracted: { title: null, company: "Finch", role: null, location: null, mode: null, salary: null, deadline: null, asksForReferences: false, language: "English", requirements: [{ text: "Angular", kind: "skill", skill: "Angular", years: null, language: null }] },
        documents: { create: { kind: "RESUME", units: [summary, role] } },
      },
    });
  });
  const doubt = async (over: Partial<QuestionData> = {}, key = "confirm:app-1:1") => {
    await ask({ key, kind: "confirm", applicationId: "app-1", text: "¿Angular?", data: { document: "RESUME", unitId: "summary", quote: "I built tools in Angular.", safeText: without, textHash: unitTextHash(summary.text), ...over } });
    return (await row(key)).id;
  };
  const units = async () => (await prisma().document.findFirstOrThrow({ where: { applicationId: "app-1" } })).units as Unit[];
  const stage = async () => (await prisma().preparation.findUniqueOrThrow({ where: { applicationId: "app-1" } })).stage;

  it("stays with a yes, is remembered for this application, and settles the same thing elsewhere", async () => {
    const id = await doubt();
    await doubt({ unitId: "experience:e1", quote: role.text }, "confirm:app-1:2");
    await doubt({ unitId: "experience:e1", quote: "Built it in Terraform" }, "confirm:app-1:3");
    expect(await answer(id, "yes", { factText: "I've built internal tools in Angular at work.", saveAs: "application" })).toEqual(done);
    expect((await units())[0]).toEqual({ id: "summary", label: "Summary", text: summary.text });
    expect(await loadFactTexts("app-1")).toEqual(["I've built internal tools in Angular at work."]);
    expect(await facts()).toEqual([]);
    expect(await row("confirm:app-1:1")).toMatchObject({ status: "answered", level: "yes", contentEnc: null });
    expect(await row("confirm:app-1:2")).toMatchObject({ status: "answered", level: "yes", contentEnc: null });
    expect((await openQuestions("app-1")).map((question) => question.key)).toEqual(["confirm:app-1:3"]);
    expect(await stage()).toBe("needs-you");
    expect(await answer(id, "yes")).toMatchObject({ ok: false });
  });

  it("can be remembered in the profile instead", async () => {
    await answer(await doubt(), "yes", { factText: "Angular at work.", saveAs: "profile" });
    expect(await facts()).toEqual(["Angular at work."]);
    expect(await stage()).toBe("ready");
  });

  it("comes out with a no, with its Undo in the chat", async () => {
    expect(await answer(await doubt(), "no")).toEqual(done);
    expect(await units()).toEqual([{ id: "summary", label: "Summary", text: without }, role]);
    const [message] = await prisma().chatMessage.findMany();
    expect(message).toMatchObject({ role: "AI", undone: false, edits: [{ document: "RESUME", unitId: "summary", text: without, previousText: summary.text, previousUnverified: ["Angular"] }] });
    expect(await prisma().fact.count()).toBe(0);
    expect(await stage()).toBe("ready");
  });

  it("keeps how it really was with “not quite”, and takes the claim out", async () => {
    const id = await doubt();
    expect(await answer(id, "nuance")).toMatchObject({ ok: false, error: "Write how it really was first." });
    expect((await units())[0].text).toBe(summary.text);
    expect(await answer(id, "nuance", { text: "Solo en mis proyectos", factText: "Angular: in projects of my own, not in a job.", saveAs: "profile" })).toEqual(done);
    expect((await units())[0].text).toBe(without);
    expect(await facts()).toEqual(["Angular: in projects of my own, not in a job."]);
  });

  it("never writes over what the user changed since: only the claim comes out", async () => {
    const id = await doubt();
    const edited = "I know Python and SQL very well. I built tools in Angular. Based in Vigo.";
    await prisma().document.updateMany({ data: { units: [{ ...summary, text: edited }, role] } });
    expect(await answer(id, "no")).toEqual(done);
    expect((await units())[0].text).toBe("I know Python and SQL very well. Based in Vigo.");
  });

  it("is done when the user took it out already", async () => {
    const id = await doubt();
    await prisma().document.updateMany({ data: { units: [{ ...summary, text: "All new." }, role] } });
    expect(await answer(id, "no")).toEqual(done);
    expect((await units())[0].text).toBe("All new.");
    expect(await prisma().chatMessage.count()).toBe(0);
  });

  it("stays open when nothing would be left of its part", async () => {
    const id = await doubt({ unitId: "experience:e1", quote: role.text, safeText: undefined });
    expect(await answer(id, "no")).toEqual({ ok: false, error: "Nothing would be left of the Norte role without it. Change that part by hand, then answer again." });
    expect((await row("confirm:app-1:1")).status).toBe("open");
  });

  it("changes nothing once the application was sent", async () => {
    const id = await doubt();
    await prisma().application.update({ where: { id: "app-1" }, data: { status: "SENT", sentAt: new Date() } });
    expect(await answer(id, "no")).toMatchObject({ ok: false, error: expect.stringContaining("already sent") });
    expect((await units())[0].text).toBe(summary.text);
  });

  it("no longer holds the application back once dismissed", async () => {
    await dismissDoubt({ id: await doubt() });
    expect(await stage()).toBe("ready");
    expect((await units())[0].text).toBe(summary.text);
  });
});

describe("a form's question", () => {
  const key = formQuestionKey("Notice period", ["15 days", "1 month"]);
  const waiting = (questionKey: string): PreparedAnswer => ({ ref: { name: "q", htmlId: "q", label: "notice period", kind: "select", options: "15 days|1 month" }, value: "", by: "ai", review: true, required: true, evidence: "", missing: "Ask.", questionKey });

  it("goes to every application that waits for it, and is remembered", async () => {
    for (const id of ["a", "b"]) {
      await prisma().application.create({ data: { id } });
      await saveAnswers(id, [waiting(key)], "answer-form@1");
    }
    await ask({ key, kind: "form", text: "Notice period", data: { options: ["15 days", "1 month"], required: true } });
    const { id } = await row(key);
    expect(await answer(id, "text", { text: "two weeks" })).toEqual({ ok: false, error: "Pick one of the form's own options." });
    expect(await answer(id, "text", { text: " " })).toMatchObject({ ok: false });
    expect(await answer(id, "text", { text: " 15 DAYS " })).toEqual(done);
    expect((await prisma().preparation.findMany()).map((preparation) => preparation.stage)).toEqual(["ready", "ready"]);
    expect((await rememberedAnswer(key))?.text).toBe("15 days");
    expect(await prisma().fact.count()).toBe(0);
    expect(JSON.stringify([await prisma().$queryRaw`SELECT * FROM "Question"`, await prisma().$queryRaw`SELECT * FROM "Preparation"`])).not.toMatch(/15 days|Notice/i);
  });
});

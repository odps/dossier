import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { MockProvider } from "@/lib/ai/providers/mock";
import { createTestClient, resetDatabase, TEST_PROFILE_ID } from "@/test/db";

import { formAnswersJob } from "./answers-job";
import { loadFillContext } from "./context";
import { NO_SAVED_ANSWERS } from "./saved";
import { bookmarkletKey, currentBookmarkletKey, isBookmarkletKey, loadSavedAnswers, renewBookmarkletKey, saveSavedAnswers } from "./settings";

// (Xperia fork) The form filler against the database: the bookmarklet's key,
// the saved answers (encrypted), what the /fill window loads, and the AI drafts.

const db = vi.hoisted(() => ({ client: undefined as ReturnType<typeof createTestClient> | undefined }));
vi.mock("@/lib/prisma", async () => {
  const { createTestClient } = await import("@/test/db");
  db.client = createTestClient();
  return { prisma: db.client };
});
vi.mock("@/lib/env", () => ({ env: { DOSSIER_SECRET: "a".repeat(32) } }));
const provider = vi.hoisted(() => ({ current: undefined as unknown }));
vi.mock("@/lib/ai", () => ({ getAiProvider: async () => provider.current }));
vi.mock("@/lib/ai/task-options", () => ({ loadTaskOptions: async () => ({ creativity: "BALANCED", strict: true, language: null }) }));
vi.mock("@/lib/jobs/runner", () => ({ defineJob: <T,>(definition: T) => definition }));

const prisma = () => db.client!;
const LETTER = [
  { id: "greeting", label: "Greeting", text: "Dear Acme team," },
  { id: "paragraph:1", label: "Paragraph 1", text: "I build payment systems." },
  { id: "sign-off", label: "Sign-off", text: "Kind regards," },
];

beforeEach(async () => {
  await resetDatabase(prisma());
  await prisma().profileField.createMany({
    data: [
      { key: "name", value: "Ada Example" },
      { key: "email", value: "ada@example.com" },
      { key: "phone", value: "+34 600 000 000" },
      { key: "city", value: "Valencia" },
      { key: "country", value: "Spain" },
    ],
  });
  await prisma().profile.update({ where: { id: TEST_PROFILE_ID }, data: { headline: "Backend engineer", summary: "Builds payment systems." } });
});
afterAll(() => prisma().$disconnect());

describe("the bookmarklet's key", () => {
  it("is derived, not stored, and a new one stops the old", async () => {
    const first = await currentBookmarkletKey();
    expect(first).toBe(bookmarkletKey(0, "a".repeat(32)));
    expect(first).toMatch(/^[\w-]{43}$/);
    expect(await isBookmarkletKey(first)).toBe(true);
    expect(await isBookmarkletKey("not-it")).toBe(false);
    expect(await prisma().setting.count()).toBe(0);

    const second = await renewBookmarkletKey();
    expect(second).not.toBe(first);
    expect(await isBookmarkletKey(first)).toBe(false);
    expect(await isBookmarkletKey(second)).toBe(true);
    // Only the generation is stored.
    expect(await prisma().setting.findMany({ select: { key: true, value: true } })).toEqual([{ key: "formFillerGeneration", value: "1" }]);
  });
});

describe("the saved answers", () => {
  it("are stored encrypted, and removed when emptied", async () => {
    await saveSavedAnswers({ ...NO_SAVED_ANSWERS, gender: "Prefer not to say", sponsorship: "no" });
    const [row] = await prisma().setting.findMany({ where: { key: "formFillerAnswersEnc" } });
    expect(row.value).toMatch(/^v1\./);
    expect(row.value).not.toContain("Prefer");
    expect(await loadSavedAnswers()).toEqual({ ...NO_SAVED_ANSWERS, gender: "Prefer not to say", sponsorship: "no" });

    await saveSavedAnswers(NO_SAVED_ANSWERS);
    expect(await prisma().setting.count({ where: { key: "formFillerAnswersEnc" } })).toBe(0);
    expect(await loadSavedAnswers()).toEqual(NO_SAVED_ANSWERS);
  });

  it("read as none when they can't be decrypted", async () => {
    await prisma().setting.create({ data: { key: "formFillerAnswersEnc", value: "v1.broken.value" } });
    expect(await loadSavedAnswers()).toEqual(NO_SAVED_ANSWERS);
  });
});

describe("what the /fill window loads", () => {
  beforeEach(async () => {
    await prisma().application.create({
      data: {
        id: "acme",
        profileId: TEST_PROFILE_ID,
        company: "Acme",
        role: "Platform Engineer",
        postingUrl: "https://jobs.lever.co/acme/0a1b2c3d-1111-2222-3333-444455556666",
        tone: "WARM",
        language: "English",
        documents: { create: [{ kind: "RESUME", units: [] }, { kind: "COVER_LETTER", units: LETTER }] },
      },
    });
    await prisma().application.create({ data: { id: "old", company: "Acme", role: "Old", archivedAt: new Date() } });
    await prisma().application.create({ data: { id: "agent", company: "Acme", role: "Draft", awaitingReview: true } });
  });

  it("finds the application from the page, with its letter and files, and knows the bookmarklet", async () => {
    const context = await loadFillContext({
      key: await currentBookmarkletKey(),
      origin: "https://jobs.lever.co",
      page: { url: "https://jobs.lever.co/acme/0a1b2c3d-1111-2222-3333-444455556666/apply", title: "Acme - Platform Engineer" },
      profileId: null,
    });
    expect(context.linked).toBe(true);
    expect(context.applicationId).toBe("acme");
    // Archived applications and agent drafts not approved yet aren't offered.
    expect(context.applications.map((application) => application.id)).toEqual(["acme"]);
    expect(context.applications[0]).toMatchObject({ hasResume: true, hasLetter: true });
    expect(context.answers.text).toMatchObject({ firstName: "Ada", email: "ada@example.com", location: "Valencia, Spain", desiredRole: "Platform Engineer" });
    expect(context.answers.text.coverLetterText).toBe("Dear Acme team,\n\nI build payment systems.\n\nKind regards,\nAda Example");
    expect(context.answers.files).toEqual({ resume: true, coverLetter: true });
  });

  it("uses the profile alone when asked, and doesn't trust a stale key", async () => {
    const context = await loadFillContext({ key: "old-key", origin: null, page: { url: "https://jobs.lever.co/acme/x/apply", title: "" }, applicationId: null, profileId: null });
    expect(context).toMatchObject({ linked: false, applicationId: null, profileId: TEST_PROFILE_ID });
    expect(context.answers.files).toEqual({ resume: false, coverLetter: false });
    expect(context.answers.text.coverLetterText).toBe("");
  });

  it("adds the saved answers, and relocation once the profile's workplace was looked at", async () => {
    await saveSavedAnswers({ ...NO_SAVED_ANSWERS, howDidYouHear: "LinkedIn", workAuthorization: "yes" });
    let context = await loadFillContext({ key: null, origin: null, page: null, profileId: null });
    expect(context.answers.text.howDidYouHear).toBe("LinkedIn");
    expect(context.answers.yesNo).toEqual({ workAuthorization: true });

    await prisma().profile.update({ where: { id: TEST_PROFILE_ID }, data: { workplaceSeenAt: new Date() } });
    context = await loadFillContext({ key: null, origin: null, page: null, profileId: null });
    expect(context.answers.yesNo).toEqual({ workAuthorization: true, relocate: false });
  });
});

describe("AI drafts for the form's questions", () => {
  const run = (questions: { id: string; label: string }[], applicationId: string | null = null) =>
    formAnswersJob.run(
      { applicationId, profileId: null, lang: "es-ES", questions: questions.map((question) => ({ ...question, description: "", maxLength: 40 })) },
      { id: "job", step: async () => {}, signal: new AbortController().signal },
    );

  it("asks the Ask task each question, in the form's language, and keeps what it can't answer empty", async () => {
    const mock = new MockProvider({ reply: (call) => (String(call.messages.at(-1)?.content).includes("salary") ? "NEED_INFO: your salary expectation" : "Porque construyo sistemas de pago y quiero hacerlo en Acme.") });
    provider.current = mock;
    const { answers } = await run([
      { id: "f1", label: "¿Por qué Acme?" },
      { id: "f2", label: "What salary do you expect?" },
    ]);
    expect(answers).toEqual([
      // Cut to the field's 40 characters.
      { id: "f1", text: "Porque construyo sistemas de pago y quie", missing: "" },
      { id: "f2", text: "", missing: "your salary expectation" },
    ]);
    expect(mock.calls).toHaveLength(2);
    expect(mock.calls[0].system).toContain("Write everything in Spanish.");
    expect(String(mock.calls[0].messages.at(-1)?.content)).toContain("«¿Por qué Acme?»");
  });
});

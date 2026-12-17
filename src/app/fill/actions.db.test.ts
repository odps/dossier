import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestClient, resetDatabase } from "@/test/db";

import { draftFormAnswers, loadFill, noteFormFilled } from "./actions";

// (Xperia fork) The /fill window's actions, signed in, against the test database.

const db = vi.hoisted(() => ({ client: undefined as ReturnType<typeof createTestClient> | undefined }));
vi.mock("@/lib/prisma", async () => {
  const { createTestClient } = await import("@/test/db");
  db.client = createTestClient();
  return { prisma: db.client };
});
vi.mock("@/lib/auth/session", () => ({
  getSession: async () => ({ persistent: false, issuedAt: new Date(), expiresAt: new Date(Date.now() + 60_000) }),
}));
vi.mock("@/lib/env", () => ({ env: { DOSSIER_SECRET: "a".repeat(32) } }));
// Jobs are recorded, not run: drafting itself is tested with the job.
vi.mock("@/lib/jobs/runner", () => ({
  defineJob: <T,>(definition: T) => definition,
  startJob: async (definition: { type: string }, input: object, options: { key?: string; applicationId?: string }) =>
    (await db.client!.job.create({ data: { type: definition.type, key: options.key, applicationId: options.applicationId, input } })).id,
}));

const prisma = () => db.client!;
const question = { id: "f1", label: "Why us?", description: "", maxLength: null };

beforeEach(async () => {
  await resetDatabase(prisma());
  await prisma().application.create({ data: { id: "acme", company: "Acme", role: "Engineer" } });
});
afterAll(() => prisma().$disconnect());

describe("the /fill window's actions", () => {
  it("loads the context", async () => {
    const result = await loadFill({ key: null, origin: null, page: null, profileId: null });
    expect(result).toMatchObject({ ok: true, data: { linked: false, applicationId: null, applications: [{ id: "acme" }] } });
  });

  it("starts AI drafts for the application, and limits how many in an hour", async () => {
    const started = await draftFormAnswers({ applicationId: "acme", profileId: null, lang: "en", questions: [question] });
    expect(started.ok).toBe(true);
    const job = await prisma().job.findFirstOrThrow();
    expect(job).toMatchObject({ type: "form-answers", key: "form-answers", applicationId: "acme" });

    await prisma().job.createMany({ data: Array.from({ length: 11 }, () => ({ type: "form-answers", key: "form-answers", input: {} })) });
    expect(await draftFormAnswers({ applicationId: null, profileId: null, lang: "en", questions: [question] })).toMatchObject({ ok: false, error: expect.stringContaining("a lot of drafts") });
  });

  it("refuses drafts for an application that's gone, and more than ten questions", async () => {
    expect(await draftFormAnswers({ applicationId: "gone", profileId: null, lang: "en", questions: [question] })).toMatchObject({ ok: false, error: "That application no longer exists." });
    const many = Array.from({ length: 11 }, (_, index) => ({ ...question, id: `f${index}` }));
    expect((await draftFormAnswers({ applicationId: null, profileId: null, lang: "en", questions: many })).ok).toBe(false);
  });

  it("notes the fill on the application, without values unless asked to keep the answers", async () => {
    expect(await noteFormFilled({ applicationId: "acme", host: "jobs.lever.co", filled: 9, review: 1, attached: ["resume"], answers: [] })).toMatchObject({ ok: true, toast: "Noted on the application." });
    expect(await noteFormFilled({ applicationId: "acme", host: "jobs.lever.co", filled: 9, review: 1, attached: [], answers: [{ question: "Why us?", answer: "The product." }] })).toMatchObject({ ok: true });
    const notes = await prisma().note.findMany({ orderBy: { createdAt: "asc" } });
    expect(notes.map((note) => note.body)).toEqual([
      "Filled the application form on jobs.lever.co with Dossier: 9 fields, 1 left to check or fill by hand. Attached the tailored resume. Dossier doesn't submit forms: check it was sent.",
      expect.stringContaining("Why us?\nThe product."),
    ]);
  });

  it("refuses a host that isn't one", async () => {
    expect((await noteFormFilled({ applicationId: "acme", host: "evil.example/<b>", filled: 1, review: 0, attached: [], answers: [] })).ok).toBe(false);
    expect(await prisma().note.count()).toBe(0);
  });
});

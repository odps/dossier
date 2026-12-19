import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestClient, resetDatabase } from "@/test/db";

import { PROTOCOL, PROTOCOL_VERSION } from "@/lib/form-filler/types";
import { saveSettings } from "@/lib/settings-data";

import { claimAutoFill, draftFormAnswers, keepFormAnswers, loadFill, noteFormFilled } from "./actions";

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

const budget = vi.hoisted(() => ({ ok: true }));
vi.mock("@/lib/ai/budget", () => ({ automaticAiBudget: async () => ({ spent: 0, limit: 5, allowedNow: 5, ok: budget.ok }) }));

const prisma = () => db.client!;
const question = { id: "f1", label: "Why us?", description: "", maxLength: null };

beforeEach(async () => {
  await resetDatabase(prisma());
  budget.ok = true;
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
    expect(job).toMatchObject({ type: "form-answers", key: "form-answers", applicationId: "acme", input: { keep: false } });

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

  it("keeps the page's fields with an application not sent, and drafts by itself only within the month's budget", async () => {
    const form = {
      p: PROTOCOL,
      v: PROTOCOL_VERSION,
      type: "form",
      key: "k",
      page: { url: "https://careers.acme.example/apply", title: "Apply", lang: "en" },
      fields: [{ id: "f1", kind: "textarea", label: "Why us?", name: "why", htmlId: "why", placeholder: "", autocomplete: "", description: "", section: "", options: [], required: true, multiple: false, hasValue: false, maxLength: null, accept: "" }],
      frames: [],
      build: 2,
    };
    await prisma().application.update({ where: { id: "acme" }, data: { postingUrl: "https://careers.acme.example/jobs/engineer" } });
    const origin = "https://careers.acme.example";
    expect(await draftFormAnswers({ applicationId: "acme", profileId: null, lang: "en", questions: [question], form, origin, auto: true })).toMatchObject({ ok: true, data: { jobId: expect.any(String), kept: true } });
    expect(await prisma().job.findFirstOrThrow()).toMatchObject({ input: { keep: true } });
    // Only the fields: never where the page says it is.
    expect(await prisma().preparation.findUniqueOrThrow({ where: { applicationId: "acme" } })).toMatchObject({ formSource: "BROWSER", formUrl: "", formFields: form.fields });

    // A page's message that isn't one is ignored, and one read from Greenhouse isn't replaced.
    await prisma().preparation.update({ where: { applicationId: "acme" }, data: { formSource: "GREENHOUSE", formFields: [] } });
    await draftFormAnswers({ applicationId: "acme", profileId: null, lang: "en", questions: [question], form, origin });
    await draftFormAnswers({ applicationId: "acme", profileId: null, lang: "en", questions: [question], form: { ...form, fields: "x" }, origin });
    expect(await prisma().preparation.findUniqueOrThrow({ where: { applicationId: "acme" } })).toMatchObject({ formSource: "GREENHOUSE", formFields: [] });

    budget.ok = false;
    expect(await draftFormAnswers({ applicationId: "acme", profileId: null, lang: "en", questions: [question], auto: true })).toEqual({ ok: true, data: { jobId: null, kept: false } });
    expect(await prisma().job.count()).toBe(3);
  });

  it("keeps a page's fields only from the application's own site, or when the user chose it in the window", async () => {
    await prisma().application.update({ where: { id: "acme" }, data: { postingUrl: "https://careers.acme.example/jobs/engineer" } });
    const field = { id: "f1", kind: "textarea", label: "Why us?", name: "why", htmlId: "why", placeholder: "", autocomplete: "", description: "", section: "", options: [], required: true, multiple: false, hasValue: false, maxLength: null, accept: "" };
    // Another site, titled like Acme's form and saying it's Acme's: matched by its title, it drafts, but keeps nothing.
    const form = { p: PROTOCOL, v: PROTOCOL_VERSION, type: "form", key: "k", page: { url: "https://careers.acme.example/apply", title: "Acme · Engineer", lang: "en" }, fields: [field], frames: [], build: 2 };
    for (const origin of ["https://evil.example", null]) {
      expect(await draftFormAnswers({ applicationId: "acme", profileId: null, lang: "en", questions: [question], form, origin, auto: true })).toMatchObject({ ok: true, data: { jobId: expect.any(String), kept: false } });
    }
    expect(await prisma().preparation.count()).toBe(0);
    expect(await prisma().job.findMany({ select: { input: true } })).toEqual([{ input: expect.objectContaining({ keep: false }) }, { input: expect.objectContaining({ keep: false }) }]);
    // Chosen by the user there: it's theirs to say which application it is.
    expect(await draftFormAnswers({ applicationId: "acme", profileId: null, lang: "en", questions: [question], form, origin: "https://evil.example", chosen: true })).toMatchObject({ ok: true, data: { kept: true } });
    expect(await prisma().preparation.findUniqueOrThrow({ where: { applicationId: "acme" } })).toMatchObject({ formSource: "BROWSER" });
  });

  it("gives the one automatic fill of a validated application once, within a day, while the setting is on", async () => {
    await prisma().preparation.create({ data: { applicationId: "acme", approvedAt: new Date() } });
    const [first, second] = await Promise.all([claimAutoFill({ applicationId: "acme" }), claimAutoFill({ applicationId: "acme" })]);
    expect([first, second].map((result) => (result.ok ? result.data.claimed : null)).sort()).toEqual([false, true]);

    await prisma().preparation.update({ where: { applicationId: "acme" }, data: { filledAt: null, approvedAt: new Date(Date.now() - 25 * 60 * 60 * 1000) } });
    expect(await claimAutoFill({ applicationId: "acme" })).toEqual({ ok: true, data: { claimed: false } });

    await prisma().preparation.update({ where: { applicationId: "acme" }, data: { approvedAt: new Date() } });
    await saveSettings({ formAutoFill: "ask" });
    expect(await claimAutoFill({ applicationId: "acme" })).toEqual({ ok: true, data: { claimed: false } });
    await saveSettings({ formAutoFill: "approved" });
    await prisma().application.update({ where: { id: "acme" }, data: { status: "SENT", sentAt: new Date() } });
    expect(await claimAutoFill({ applicationId: "acme" })).toEqual({ ok: true, data: { claimed: false } });
    expect(await claimAutoFill({ applicationId: "gone" })).toEqual({ ok: true, data: { claimed: false } });
  });

  it("keeps a filled form from filling by itself again, noted or not", async () => {
    await prisma().preparation.create({ data: { applicationId: "acme", approvedAt: new Date() } });
    await noteFormFilled({ applicationId: "acme", host: "jobs.lever.co", filled: 3, review: 0, attached: [], answers: [], note: false });
    expect(await prisma().note.count()).toBe(0);
    expect((await prisma().preparation.findUniqueOrThrow({ where: { applicationId: "acme" } })).filledAt).toBeInstanceOf(Date);
    expect(await claimAutoFill({ applicationId: "acme" })).toEqual({ ok: true, data: { claimed: false } });
  });

  it("remembers the answers the user wrote, for the company or for any", async () => {
    const answers = [{ question: "Notice period?", options: ["1 month", "3 months"], answer: "1 month" }];
    expect(await keepFormAnswers({ applicationId: "acme", scope: "company", answers })).toMatchObject({ ok: true, toast: "Remembered 1 answer." });
    expect(await keepFormAnswers({ applicationId: "acme", scope: "all", answers })).toMatchObject({ ok: true });
    const kept = await prisma().question.findMany({ select: { kind: true, status: true, contentEnc: true } });
    expect(kept).toHaveLength(2);
    expect(kept.every((question) => question.kind === "form" && question.status === "answered" && !question.contentEnc?.includes("1 month"))).toBe(true);
    await prisma().application.create({ data: { id: "nameless" } });
    expect(await keepFormAnswers({ applicationId: "nameless", scope: "company", answers })).toMatchObject({ ok: false });
  });
});

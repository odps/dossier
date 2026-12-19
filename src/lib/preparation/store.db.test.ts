import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestClient, resetDatabase } from "@/test/db";

import { applyFormAnswer, approvalOf, loadPreparation, purgePreparations, restage, saveAnswers, saveOwnAnswer, saveReview } from "./store";
import type { PreparedAnswer, Review } from "./types";

// (Xperia fork) Applications made ready, as the database keeps them: what's
// personal encrypted, what the user wrote never lost, and gone after 90 days.

const db = vi.hoisted(() => ({ client: undefined as ReturnType<typeof createTestClient> | undefined }));
vi.mock("@/lib/prisma", async () => {
  const { createTestClient } = await import("@/test/db");
  db.client = createTestClient();
  return { prisma: db.client };
});
vi.mock("@/lib/env", () => ({ env: { DOSSIER_SECRET: "a".repeat(32) } }));

const prisma = () => db.client!;
const ref = (name: string, label = name, options = "") => ({ name, htmlId: name, label, kind: options ? "select" : "text", options });
const answer = (name: string, value: string, changes: Partial<PreparedAnswer> = {}): PreparedAnswer => ({ ref: ref(name), value, by: "profile", review: false, required: true, evidence: "", missing: "", questionKey: null, ...changes });
const REVIEW: Review = { at: "2026-12-18T10:00:00.000Z", textsHash: "h", summary: "Dos cambios de estilo.", changed: 2, hardQuestions: [{ question: "¿Kubernetes en producción?", why: "Lo piden.", answer: "Solo en un proyecto propio.", honestGap: true }], missed: [] };

const application = (id: string, data: Record<string, unknown> = {}) => prisma().application.create({ data: { id, company: "Acme", role: "Data Engineer", ...data } });

beforeEach(async () => {
  await resetDatabase(prisma());
  await application("app-1");
});
afterAll(() => prisma().$disconnect());

describe("what's kept", () => {
  it("is encrypted: neither the answers nor the review are in the table in clear", async () => {
    await saveAnswers("app-1", [answer("phone", "+34 600 111 222"), answer("salary", "42.000 €")], "answer-form@1 x");
    await saveReview("app-1", REVIEW, "review-application@1");
    const row = await prisma().preparation.findUniqueOrThrow({ where: { applicationId: "app-1" } });
    const dump = JSON.stringify(row);
    for (const personal of ["600 111 222", "42.000", "Kubernetes", "Dos cambios"]) expect(dump).not.toContain(personal);
    expect(row.answersEnc).toMatch(/^v1\./);
    expect(row.answeredWith).toBe("answer-form@1 x");
    const loaded = await loadPreparation("app-1");
    expect(loaded).toMatchObject({ stage: "queued", review: REVIEW, formUrl: "", approvedAt: null, filledAt: null });
    expect(loaded!.answers.map((entry) => entry.value)).toEqual(["+34 600 111 222", "42.000 €"]);
  });

  it("reads what can't be decrypted as not there, so it's made again", async () => {
    await prisma().preparation.create({ data: { applicationId: "app-1", answersEnc: "v1.broken.value", reviewEnc: "v1.broken.value" } });
    expect(await loadPreparation("app-1")).toMatchObject({ review: null, answers: [] });
    expect(await loadPreparation("gone")).toBeNull();
  });

  it("keeps the user's own answer when it's prepared again, and takes back a validation when answers change", async () => {
    await saveAnswers("app-1", [answer("why", "", { by: "ai" }), answer("email", "a@example.com")], "v1");
    await saveOwnAnswer("app-1", ref("why"), "Because of the product.");
    await prisma().preparation.update({ where: { applicationId: "app-1" }, data: { approvedAt: new Date(), filledAt: new Date() } });
    await saveAnswers("app-1", [answer("why", "An AI's take.", { by: "ai" }), answer("email", "a@example.com")], "v2");
    const loaded = await loadPreparation("app-1");
    expect(loaded!.answers.map(({ value, by }) => [value, by])).toEqual([["Because of the product.", "user"], ["a@example.com", "profile"]]);
    // Nothing changed: still validated.
    expect(loaded).toMatchObject({ approvedAt: expect.any(Date) });

    await saveOwnAnswer("app-1", ref("email"), "b@example.com");
    expect(await loadPreparation("app-1")).toMatchObject({ approvedAt: null, filledAt: null });
    expect(await saveOwnAnswer("app-1", ref("gone"), "x")).toBe(false);
  });

  it("takes back a validation when a document changed after it", async () => {
    const approvedAt = new Date("2026-12-18T10:00:00Z");
    expect(approvalOf(approvedAt, [{ updatedAt: new Date("2026-12-18T09:00:00Z") }])).toEqual(approvedAt);
    expect(approvalOf(approvedAt, [{ updatedAt: new Date("2026-12-18T11:00:00Z") }])).toBeNull();
    await prisma().preparation.create({ data: { applicationId: "app-1", approvedAt: new Date(Date.now() - 1000) } });
    await prisma().document.create({ data: { applicationId: "app-1", kind: "RESUME", units: [] } });
    expect(await loadPreparation("app-1")).toMatchObject({ approvedAt: null });
  });
});

describe("restage", () => {
  it("needs the user while something required or a doubt waits, and is ready after", async () => {
    await saveAnswers("app-1", [answer("why", "", { questionKey: "form:why" }), answer("hobby", "", { required: false })], "v1");
    await prisma().preparation.update({ where: { applicationId: "app-1" }, data: { stage: "ready" } });
    expect(await restage("app-1")).toBe("needs-you");

    await saveOwnAnswer("app-1", ref("why"), "Because.");
    expect(await restage("app-1")).toBe("ready");
    await prisma().question.create({ data: { key: "confirm:app-1:1", kind: "confirm", applicationId: "app-1" } });
    expect(await restage("app-1")).toBe("needs-you");
    expect((await prisma().preparation.findUniqueOrThrow({ where: { applicationId: "app-1" } })).readyAt).toBeInstanceOf(Date);
  });

  it("leaves one being prepared, or with nothing made yet, as it is", async () => {
    await prisma().preparation.create({ data: { applicationId: "app-1" } });
    expect(await restage("app-1")).toBe("queued");
    await saveReview("app-1", REVIEW, "r");
    await prisma().preparation.update({ where: { applicationId: "app-1" }, data: { stage: "preparing" } });
    expect(await restage("app-1")).toBe("preparing");
    expect(await restage("nothing-here")).toBe("queued");
  });
});

describe("applyFormAnswer", () => {
  it("answers every application not sent that waits for it, and only what waits", async () => {
    await application("app-2");
    await application("sent", { status: "SENT", sentAt: new Date() });
    for (const id of ["app-1", "app-2", "sent"]) await saveAnswers(id, [answer("why", "", { questionKey: "form:why" }), answer("other", "", { questionKey: "form:other" })], "v1");
    await saveOwnAnswer("app-2", ref("why"), "My own words.");

    expect(await applyFormAnswer("form:why", "  Because.  ")).toEqual(["app-1"]);
    expect((await loadPreparation("app-1"))!.answers.map(({ value, by }) => [value, by])).toEqual([["Because.", "user"], ["", "profile"]]);
    expect((await loadPreparation("app-2"))!.answers[0].value).toBe("My own words.");
    expect((await loadPreparation("sent"))!.answers[0].value).toBe("");
    expect(await applyFormAnswer("form:why", " ")).toEqual([]);
  });

  it("(Xperia fork) keeps the options chosen as values when the question takes several", async () => {
    await saveAnswers("app-1", [answer("langs", "", { questionKey: "form:langs" })], "v1");
    expect(await applyFormAnswer("form:langs", "Spanish\nEnglish", ["Spanish", "English"])).toEqual(["app-1"]);
    expect((await loadPreparation("app-1"))!.answers[0]).toMatchObject({ value: "Spanish\nEnglish", values: ["Spanish", "English"], by: "user" });
  });
});

describe("purgePreparations", () => {
  it("deletes what's encrypted 90 days after an application was sent or closed, and its doubts' words", async () => {
    const now = new Date("2026-12-18T10:00:00Z");
    const days = (count: number) => new Date(now.getTime() - count * 24 * 60 * 60 * 1000);
    await application("old", { status: "SENT", sentAt: days(100) });
    await application("recent", { status: "SENT", sentAt: days(30) });
    await application("declined", { status: "DECLINED", events: { create: { from: "DRAFT", to: "DECLINED", at: days(95) } } });
    await application("archived", { archivedAt: days(91) });
    for (const id of ["app-1", "old", "recent", "declined", "archived"]) {
      await saveAnswers(id, [answer("phone", "+34 600 111 222")], "v1");
      await saveReview(id, REVIEW, "r");
      await prisma().question.create({ data: { key: `confirm:${id}:1`, kind: "confirm", applicationId: id, contentEnc: "v1.x.y" } });
    }

    expect(await purgePreparations(now)).toBe(3);
    const rows = await prisma().preparation.findMany({ orderBy: { applicationId: "asc" } });
    expect(rows.map((row) => [row.applicationId, row.answersEnc !== null, row.reviewEnc !== null])).toEqual([
      ["app-1", true, true],
      ["archived", false, false],
      ["declined", false, false],
      ["old", false, false],
      ["recent", true, true],
    ]);
    const questions = await prisma().question.findMany({ orderBy: { key: "asc" } });
    expect(questions.map((question) => [question.applicationId, question.status, question.contentEnc !== null])).toEqual([
      ["app-1", "open", true],
      ["archived", "dismissed", false],
      ["declined", "dismissed", false],
      ["old", "dismissed", false],
      ["recent", "open", true],
    ]);
    expect(await purgePreparations(now)).toBe(0);
  });

  it("deletes a form's question, and the answer the user remembered for it, a year after it last changed", async () => {
    const now = new Date("2026-12-18T10:00:00Z");
    const days = (count: number) => new Date(now.getTime() - count * 24 * 60 * 60 * 1000);
    await prisma().question.create({ data: { key: "form:old", kind: "form", status: "answered", contentEnc: "v1.x.y", updatedAt: days(400) } });
    await prisma().question.create({ data: { key: "form:recent", kind: "form", status: "answered", contentEnc: "v1.x.y", updatedAt: days(300) } });
    // Skills' questions stay: their keys are what keeps them from being asked again.
    await prisma().question.create({ data: { key: "skill:kafka", kind: "skill", status: "answered", contentEnc: "v1.x.y", updatedAt: days(400) } });
    await purgePreparations(now);
    expect((await prisma().question.findMany({ orderBy: { key: "asc" } })).map((question) => question.key)).toEqual(["form:recent", "skill:kafka"]);
  });
});

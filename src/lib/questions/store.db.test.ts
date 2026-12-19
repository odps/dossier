import { createHash } from "node:crypto";

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { Prisma } from "@/generated/prisma/client";
import { normalizeExact } from "@/lib/form-filler/match";
import { createTestClient, resetDatabase } from "@/test/db";

import { ask, countOpenQuestions, formQuestionKey, openQuestions, questionKeyOf, rememberAnswer, rememberedAnswer } from "./store";

vi.mock("@/lib/env", () => ({ env: { DOSSIER_SECRET: "s".repeat(32) } }));
const shared = vi.hoisted(() => ({ client: undefined as ReturnType<typeof createTestClient> | undefined }));
vi.mock("@/lib/prisma", async () => {
  const { createTestClient } = await import("@/test/db");
  shared.client = createTestClient();
  return { prisma: shared.client };
});

const db = new Proxy({} as NonNullable<typeof shared.client>, { get: (_, key) => Reflect.get(shared.client!, key) });
beforeEach(() => resetDatabase(db));
afterAll(() => db.$disconnect());

/** The whole table, as a copy of the database would show it. */
const dump = async () => JSON.stringify(await db.$queryRaw`SELECT * FROM "Question"`);

// (Xperia fork) The questions for the user and the applications made ready,
// as the database keeps them.

describe("the questions' table", () => {
  it("asks each thing once, and keeps shared questions when an application goes, with its own and its preparation gone", async () => {
    const application = await db.application.create({ data: { company: "Ledgerly", preparation: { create: {} } }, include: { preparation: true } });
    expect(application.preparation).toMatchObject({ stage: "queued", formSource: "", formUrl: "", reviewEnc: null, answersEnc: null, approvedAt: null, filledAt: null });
    await expect(db.preparation.create({ data: { applicationId: application.id } })).rejects.toSatisfy((error) => error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002");

    await db.question.create({ data: { key: `confirm:${application.id}:1`, kind: "confirm", applicationId: application.id } });
    const shared = await db.question.create({ data: { key: formQuestionKey("Notice period", []), kind: "form" } });
    expect(shared).toMatchObject({ status: "open", level: "", contentEnc: null, factId: null, answeredAt: null });
    await expect(db.question.create({ data: { key: shared.key, kind: "form" } })).rejects.toSatisfy((error) => error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002");

    await db.application.delete({ where: { id: application.id } });
    expect(await db.preparation.count()).toBe(0);
    expect((await db.question.findMany()).map((question) => question.id)).toEqual([shared.id]);
  });
});

describe("asking", () => {
  it("shares a form's question between applications, so deleting one doesn't lose it", async () => {
    const [first, second] = [await db.application.create({ data: {} }), await db.application.create({ data: {} })];
    const key = formQuestionKey("¿Por qué quieres trabajar aquí?", []);
    for (const application of [first, second]) await ask({ key, kind: "form", applicationId: application.id, text: "¿Por qué quieres trabajar aquí?", data: { required: true } });
    expect(await db.question.count()).toBe(1);
    await db.application.delete({ where: { id: first.id } });
    expect(await openQuestions()).toEqual([{ id: expect.any(String), key, kind: "form", applicationId: null, text: "¿Por qué quieres trabajar aquí?", why: "", data: { required: true } }]);
  });

  it("never asks again what was answered or dismissed", async () => {
    for (const status of ["answered", "dismissed"]) {
      await db.question.create({ data: { key: `skill:${status}`, kind: "skill", status } });
      await ask({ key: `skill:${status}`, kind: "skill", text: "Again?" });
    }
    expect(await openQuestions()).toEqual([]);
    expect((await db.question.findMany()).every((question) => question.contentEnc === null)).toBe(true);
  });

  it("keeps nothing in the clear", async () => {
    const application = await db.application.create({ data: { company: "Ledgerly" } });
    await ask({ key: `confirm:${application.id}:1`, kind: "confirm", applicationId: application.id, text: "¿Lideraste ZETATEXT?", why: "ZETAWHY", data: { document: "RESUME", unitId: "summary", quote: "ZETAQUOTE", safeText: "ZETASAFE" } });
    await ask({ key: "form:1", kind: "form", text: "ZETALABEL", data: { options: ["ZETAOPTION"], company: "ZETACOMPANY" } });
    await rememberAnswer({ label: "ZETASALARY", options: [], company: "ZETACOMPANY", answer: "ZETA42000" });
    expect(await db.question.count()).toBe(3);
    expect(await dump()).not.toMatch(/ZETA/i);
    // Still all there with the key.
    expect(JSON.stringify(await openQuestions())).toMatch(/ZETATEXT.*ZETAWHY.*ZETAQUOTE.*ZETASAFE.*ZETALABEL.*ZETAOPTION.*ZETACOMPANY/);
  });

  it("counts what can't be read as not there, and asks it again", async () => {
    await ask({ key: "skill:docker", kind: "skill", text: "¿Docker?" });
    // As after DOSSIER_SECRET changed.
    await db.question.updateMany({ data: { contentEnc: "v1.AAAA.BBBB" } });
    expect(await openQuestions()).toEqual([]);
    // Nor counted, so a counter never points at nothing.
    expect(await countOpenQuestions()).toBe(0);
    await ask({ key: "skill:docker", kind: "skill", text: "¿Docker?" });
    expect((await openQuestions()).map((question) => question.text)).toEqual(["¿Docker?"]);
  });

  it("gives one application's own, or all, without those of one already sent", async () => {
    const draft = await db.application.create({ data: {} });
    const sent = await db.application.create({ data: { status: "SENT", sentAt: new Date() } });
    for (const { id } of [draft, sent]) await ask({ key: `confirm:${id}:1`, kind: "confirm", applicationId: id, text: "Is it?" });
    await ask({ key: "skill:docker", kind: "skill", text: "Docker?" });
    expect((await openQuestions(draft.id)).map((question) => question.applicationId)).toEqual([draft.id]);
    expect(await openQuestions(sent.id)).toEqual([]);
    expect(await openQuestions()).toHaveLength(2);
    expect(await countOpenQuestions()).toBe(2);
  });

  it("cuts what's too long to keep rather than losing the question", async () => {
    await ask({ key: "form:long", kind: "form", text: "q".repeat(3000), why: "w".repeat(3000) });
    const [question] = await openQuestions();
    expect([question.text.length, question.why.length]).toEqual([1000, 500]);
  });
});

describe("the answers remembered for forms", () => {
  it("come back for the same question, for one company or for any", async () => {
    await rememberAnswer({ label: "Notice period? *", options: [], company: null, answer: " 15 days " });
    await rememberAnswer({ label: "Why us?", options: [], company: "Ledgerly", answer: "Their product." });
    await rememberAnswer({ label: "Empty", options: [], company: null, answer: "  " });
    expect(await rememberedAnswer(formQuestionKey("Notice period", []))).toEqual({ text: "15 days", at: expect.any(Date) });
    expect((await rememberedAnswer(formQuestionKey("Why us", [], "ledgerly")))?.text).toBe("Their product.");
    expect(await rememberedAnswer(formQuestionKey("Why us", []))).toBeNull();
    expect(await db.question.count()).toBe(2);
  });

  it("take over a question that was waiting, and the last one stands", async () => {
    const key = formQuestionKey("Notice period", []);
    await ask({ key, kind: "form", text: "Notice period" });
    expect(await rememberedAnswer(key)).toBeNull();
    await rememberAnswer({ label: "Notice period", options: [], company: null, answer: "15 days" });
    await rememberAnswer({ label: "Notice period", options: [], company: null, answer: "1 month" });
    expect((await rememberedAnswer(key))?.text).toBe("1 month");
    expect(await openQuestions()).toEqual([]);
  });
});

describe("a form question's key", () => {
  it("is the same for the same words and options, another with other options or for one company", () => {
    const key = formQuestionKey("¿Cuál es tu periodo de preaviso? *", ["15 días", "1 mes"]);
    expect(key).toMatch(/^form:[0-9a-f]{64}$/);
    expect(formQuestionKey("Cual es tu periodo de preaviso", ["15 dias", "1 MES"])).toBe(key);
    expect(formQuestionKey("Cual es tu periodo de preaviso", ["15 dias"])).not.toBe(key);
    expect(formQuestionKey("Cual es tu periodo de preaviso", ["15 dias", "1 mes"], "Ledgerly")).not.toBe(key);
    expect(formQuestionKey("Cual es tu periodo de preaviso", ["15 dias", "1 mes"], "LEDGERLY")).toBe(formQuestionKey("Cual es tu periodo de preaviso", ["15 dias", "1 mes"], "Ledgerly"));
  });

  it("tells apart questions that differ only in a sign, so one's answer never goes to the other", () => {
    const keys = ["C", "C++", "C#"].map((skill) => formQuestionKey(`Years of experience with ${skill}?`, []));
    expect(new Set(keys).size).toBe(3);
    expect(formQuestionKey("Notice period", ["< 1 month", "> 1 month"])).not.toBe(formQuestionKey("Notice period", ["> 1 month", "< 1 month"]));
  });

  it("(Xperia fork) isn't a plain hash of the words, which would confirm a guess of them", () => {
    const key = formQuestionKey("Notice period", [], "Ledgerly");
    const parts = [normalizeExact("Notice period"), [], normalizeExact("Ledgerly")];
    expect(key).not.toBe(`form:${createHash("sha256").update(JSON.stringify(parts)).digest("hex")}`);
    expect(questionKeyOf(parts)).toBe(key.slice("form:".length));
  });
});

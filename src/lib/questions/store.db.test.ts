import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { Prisma } from "@/generated/prisma/client";
import { createTestClient, resetDatabase } from "@/test/db";

import { formQuestionKey } from "./store";

vi.mock("@/lib/env", () => ({ env: { DOSSIER_SECRET: "s".repeat(32) } }));

const db = createTestClient();
beforeEach(() => resetDatabase(db));
afterAll(() => db.$disconnect());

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
});

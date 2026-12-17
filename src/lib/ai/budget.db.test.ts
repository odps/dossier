import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { saveSettings } from "@/lib/settings-data";
import { createTestClient, resetDatabase } from "@/test/db";

import { automaticAiBudget } from "./budget";

const db = vi.hoisted(() => ({ client: undefined as ReturnType<typeof createTestClient> | undefined }));
vi.mock("@/lib/prisma", async () => {
  const { createTestClient } = await import("@/test/db");
  db.client = createTestClient();
  return { prisma: db.client };
});

const prisma = () => db.client!;
const spend = (task: string, inputTokens: number | null, outputTokens: number | null, createdAt = new Date("2026-12-01T12:00:00Z")) =>
  prisma().aiUsage.create({ data: { task, provider: "OPENAI", model: "m", inputTokens, outputTokens, createdAt } });

beforeEach(async () => {
  await resetDatabase(prisma());
  await saveSettings({ browserTimeZone: "Europe/Madrid", aiMonthlyBudget: 31, aiPriceInput: 2, aiPriceOutput: 10 });
});
afterAll(() => prisma().$disconnect());

const M = 1_000_000;

describe("what Dossier may spend on AI by itself (Xperia fork)", () => {
  it("counts the month's tokens in euros, all tasks, those not reported as none", async () => {
    await spend("write-cover-letter", M, M);
    await spend("score-posting", M / 2, null);
    await spend("write-email", M, M, new Date("2026-11-30T22:00:00Z"));
    // 23:30 UTC on the 30th is already December where the user is.
    await spend("write-email", M, null, new Date("2026-11-30T23:30:00Z"));
    expect(await automaticAiBudget("prepare", new Date("2026-12-28T12:00:00Z"))).toEqual({ spent: 15, limit: 31, allowedNow: 31, ok: true });
  });

  it("lets the month's money out a day at a time, with three days' worth ahead", async () => {
    await spend("write-cover-letter", 2 * M, null);
    expect(await automaticAiBudget("prepare", new Date("2026-12-01T13:00:00Z"))).toEqual({ spent: 4, limit: 31, allowedNow: 4, ok: false });
    expect(await automaticAiBudget("prepare", new Date("2026-12-02T13:00:00Z"))).toMatchObject({ allowedNow: 5, ok: true });
  });

  it("keeps a search to 60 %, so applications have some left", async () => {
    const end = new Date("2026-12-31T12:00:00Z");
    await spend("score-posting", 6 * M, null);
    expect(await automaticAiBudget("search", end)).toMatchObject({ spent: 12, ok: true });
    await spend("verify-fit", 4 * M, null);
    const search = await automaticAiBudget("search", end);
    expect(search).toMatchObject({ spent: 20, ok: false });
    expect(search.limit).toBeCloseTo(18.6);
    expect(await automaticAiBudget("prepare", end)).toMatchObject({ spent: 20, ok: true });
    // Nothing is left for a search once everything is spent, whoever spent it.
    await prisma().aiUsage.deleteMany();
    await spend("tailor-resume", null, 4 * M);
    expect(await automaticAiBudget("search", end)).toEqual({ spent: 40, limit: 31, allowedNow: 31, ok: false });
  });

  it("does nothing by itself with a limit of 0", async () => {
    await saveSettings({ aiMonthlyBudget: 0 });
    for (const part of ["search", "prepare"] as const) expect(await automaticAiBudget(part, new Date("2026-12-31T12:00:00Z"))).toMatchObject({ spent: 0, limit: 0, ok: false });
  });
});

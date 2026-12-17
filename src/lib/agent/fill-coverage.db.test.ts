import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestClient, resetDatabase, TEST_PROFILE_ID } from "@/test/db";

import { fillCandidateCoverage } from "./fill-coverage";

const db = vi.hoisted(() => ({ client: undefined as ReturnType<typeof createTestClient> | undefined }));
vi.mock("@/lib/prisma", async () => {
  const { createTestClient } = await import("@/test/db");
  db.client = createTestClient();
  return { prisma: db.client };
});
const prisma = () => db.client!;

const breakdown = (hit: number, total: number, must = false) => ({
  factors: [],
  cap: null,
  requirements: Array.from({ length: total }, (_, index) => ({ text: `R${index}`, mustHave: must, covered: index < hit, evidence: null })),
});
const candidate = (externalId: string) => prisma().agentCandidate.create({ data: { source: "JSEARCH", externalId, dedupeKey: externalId, score: 80 } });

beforeEach(() => resetDatabase(prisma()));
afterAll(() => prisma().$disconnect());

describe("fillCandidateCoverage (E32-2)", () => {
  it("gives candidates from before coverage the best of their kept scores, once", async () => {
    const backend = await prisma().profile.create({ data: { name: "Backend", sort: 1 } });
    await candidate("a");
    await candidate("b");
    await prisma().postingScore.createMany({
      data: [
        { source: "JSEARCH", externalId: "a", profileId: TEST_PROFILE_ID, score: 90, reasons: [], redFlags: [], scoredWith: "test", breakdown: breakdown(1, 3, true) },
        { source: "JSEARCH", externalId: "a", profileId: backend.id, score: 40, reasons: [], redFlags: [], scoredWith: "test", breakdown: breakdown(3, 3, true) },
        // Scored before breakdowns: nothing to count.
        { source: "JSEARCH", externalId: "b", profileId: TEST_PROFILE_ID, score: 70, reasons: [], redFlags: [], scoredWith: "test" },
      ],
    });
    expect(await fillCandidateCoverage()).toBe(1);
    expect(await prisma().agentCandidate.findMany({ orderBy: { externalId: "asc" }, select: { externalId: true, covered: true, requirements: true, mustMissing: true } })).toEqual([
      { externalId: "a", covered: 3, requirements: 3, mustMissing: 0 },
      { externalId: "b", covered: 0, requirements: 0, mustMissing: 0 },
    ]);
    expect(await fillCandidateCoverage()).toBe(0);
  });

  it("gives those from before odds theirs, and leaves a dismissed or skipped one alone (Xperia fork)", async () => {
    const factors = [{ factor: "requirements", points: 30, max: 35, reason: "" }, { factor: "work", points: 60, max: 65, reason: "" }];
    for (const id of ["a", "gone", "skipped"]) {
      await candidate(id);
      await prisma().agentCandidate.update({ where: { source_externalId: { source: "JSEARCH", externalId: id } }, data: { covered: 1, requirements: 3, ...(id === "gone" ? { status: "DISMISSED" } : id === "skipped" ? { skipReason: "budget" } : {}) } });
      await prisma().postingScore.create({ data: { source: "JSEARCH", externalId: id, profileId: TEST_PROFILE_ID, score: 90, reasons: [], redFlags: [], scoredWith: "test", breakdown: { ...breakdown(3, 3, true), factors } } });
    }
    expect(await fillCandidateCoverage()).toBe(1);
    const rows = await prisma().agentCandidate.findMany({ orderBy: { externalId: "asc" }, select: { externalId: true, covered: true, odds: true } });
    // Only the odds: its coverage is what the run kept.
    expect(rows).toEqual([{ externalId: "a", covered: 1, odds: expect.any(Number) }, { externalId: "gone", covered: 1, odds: null }, { externalId: "skipped", covered: 1, odds: null }]);
  });
});

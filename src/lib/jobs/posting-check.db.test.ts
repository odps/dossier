import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { FoundPosting } from "@/lib/job-search/search";
import { postingStates } from "@/lib/postings";
import { createTestClient, resetDatabase } from "@/test/db";

import { checkDuePostings, postingCheckJob, startDueCheck } from "./posting-check";

const db = vi.hoisted(() => ({ client: undefined as ReturnType<typeof createTestClient> | undefined }));
vi.mock("@/lib/prisma", async () => {
  const { createTestClient } = await import("@/test/db");
  db.client = createTestClient();
  return { prisma: db.client };
});
const prisma = () => db.client!;

vi.mock("./runner", async (original) => ({ ...(await original<typeof import("./runner")>()), startJob: vi.fn(async () => "check-job") }));
const site = vi.hoisted(() => ({ asked: [] as string[], states: {} as Record<string, "open" | "closed" | "unknown">, failOn: null as string | null }));
vi.mock("@/lib/job-search/open-check", async (original) => ({
  ...(await original<typeof import("@/lib/job-search/open-check")>()),
  checkOpen: async (posting: FoundPosting, { now }: { now: Date }) => {
    site.asked.push(posting.externalId);
    if (posting.externalId === site.failOn) throw new Error("socket hang up");
    const state = site.states[posting.externalId] ?? "open";
    return { state, checkedAt: now, atsRef: null, signals: { misses: 0, how: "test" } };
  },
}));

const now = new Date("2026-12-17T10:00:00Z");
const ago = (hours: number) => new Date(now.getTime() - hours * 3_600_000);
const posting = (externalId: string, extra: object = {}) => prisma().posting.create({ data: { source: "JSEARCH", externalId, title: "Data Engineer", description: "All of it.", ...extra } });

beforeEach(async () => {
  await resetDatabase(prisma());
  Object.assign(site, { asked: [], states: {}, failOn: null });
});
afterAll(() => prisma().$disconnect());

describe("whether the postings the user cares about are still open (Xperia fork)", () => {
  it("checks saved ones, the agent's queue and drafts not checked in a day, and nothing else", async () => {
    await posting("saved", { savedAt: now });
    await posting("saved-today", { savedAt: now, openCheckedAt: ago(5), openState: "open" });
    await posting("saved-yesterday", { savedAt: now, openCheckedAt: ago(30), openState: "open" });
    await posting("closed-lately", { savedAt: now, openCheckedAt: ago(30), openState: "closed" });
    await posting("closed-before", { savedAt: now, openCheckedAt: ago(24 * 8), openState: "closed" });
    await posting("found");
    await posting("dismissed", { dismissedAt: now, savedAt: now });
    const draft = await prisma().application.create({ data: { status: "DRAFT" } });
    await posting("draft", { applicationId: draft.id });
    const sent = await prisma().application.create({ data: { status: "SENT" } });
    await posting("sent", { applicationId: sent.id, savedAt: now });
    await posting("queued");
    await prisma().agentCandidate.create({ data: { source: "JSEARCH", externalId: "queued", dedupeKey: "queued" } });
    await posting("skipped");
    await prisma().agentCandidate.create({ data: { source: "JSEARCH", externalId: "skipped", dedupeKey: "skipped", skipReason: "budget" } });

    expect(await checkDuePostings(60, { now })).toEqual({ checked: 5, closed: 0 });
    expect(site.asked.toSorted()).toEqual(["closed-before", "draft", "queued", "saved", "saved-yesterday"]);
  });

  it("marks a closed one and does nothing else to it; found again, it's open", async () => {
    await posting("a", { savedAt: now });
    site.states = { a: "closed" };
    expect(await checkDuePostings(60, { now })).toEqual({ checked: 1, closed: 1 });
    expect(await prisma().posting.findFirstOrThrow()).toMatchObject({ openState: "closed", closedAt: now, savedAt: now, dismissedAt: null, archivedAt: null, description: "All of it." });
    expect((await postingStates([{ source: "JSEARCH", externalId: "a", url: "" }])).get("JSEARCH:a")).toMatchObject({ saved: true, open: { state: "closed", checkedAt: now.toISOString() } });
    // Not being able to tell doesn't open it; seeing it does.
    const next = new Date(now.getTime() + 8 * 86_400_000);
    site.states = { a: "unknown" };
    await checkDuePostings(60, { now: next });
    expect(await prisma().posting.findFirstOrThrow()).toMatchObject({ openState: "closed", closedAt: now, openCheckedAt: next });
    site.states = {};
    await checkDuePostings(60, { now: new Date(now.getTime() + 16 * 86_400_000) });
    expect(await prisma().posting.findFirstOrThrow()).toMatchObject({ openState: "open", closedAt: null });
  });

  it("asks the ones on a board together, up to the limit, and goes on when one fails", async () => {
    const lever = (board: string, id: number) => `LEVER:${board}:058166ca-bd65-42d6-9971-8da85de578b${id}`;
    await posting("a1", { savedAt: now, atsRef: lever("acme", 1) });
    await posting("b1", { savedAt: now, atsRef: lever("beta", 1) });
    await posting("a2", { savedAt: now, atsRef: lever("acme", 2) });
    site.failOn = "a1";
    expect(await checkDuePostings(60, { now })).toEqual({ checked: 2, closed: 0 });
    expect(site.asked.map((id) => id[0])).toEqual(["a", "a", "b"]);
    site.asked = [];
    await prisma().posting.updateMany({ data: { openCheckedAt: null } });
    expect(await checkDuePostings(1, { now })).toMatchObject({ checked: expect.any(Number) });
    expect(site.asked).toHaveLength(1);
  });

  it("starts only when something is due, with what's left of 60 a day, and holds nothing of the postings", async () => {
    const { startJob } = await import("./runner");
    expect(await startDueCheck(now)).toBeNull();
    await posting("a", { savedAt: now });
    await posting("done", { openCheckedAt: ago(2), openState: "open" });
    expect(await startDueCheck(now)).toBe("check-job");
    expect(startJob).toHaveBeenLastCalledWith(postingCheckJob, { limit: 59 }, { key: "posting-check" });
    await prisma().job.create({ data: { type: "posting-check", key: "posting-check", input: { limit: 1 } } });
    expect(await startDueCheck(now)).toBeNull();
    await prisma().job.deleteMany();
    await prisma().posting.createMany({ data: Array.from({ length: 59 }, (_, index) => ({ source: "JSEARCH", externalId: `n${index}`, openCheckedAt: ago(1) })) });
    expect(await startDueCheck(now)).toBeNull();
  });
});

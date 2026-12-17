import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { FoundPosting } from "@/lib/job-search/search";
import { DEFAULT_WORKPLACE } from "@/lib/profile-workplace";
import { createTestClient, resetDatabase } from "@/test/db";

import { candidateData } from "./candidates";
import type { FitProfile } from "./fit-filter";
import { byPromise, recentPostings, screenPosting } from "./screen";

const db = vi.hoisted(() => ({ client: undefined as ReturnType<typeof createTestClient> | undefined }));
vi.mock("@/lib/prisma", async () => {
  const { createTestClient } = await import("@/test/db");
  db.client = createTestClient();
  return { prisma: db.client };
});
const prisma = () => db.client!;

const steps = vi.hoisted(() => ({ list: [] as string[], whole: null as string | null, state: "open" as "open" | "closed" | "unknown", text: undefined as string | undefined }));
vi.mock("@/lib/job-search/enrich", async (original) => ({
  ...(await original<typeof import("@/lib/job-search/enrich")>()),
  enrichPosting: async (posting: FoundPosting) => {
    steps.list.push("enrich");
    return steps.whole === null ? { posting, changed: false } : { posting: { ...posting, description: steps.whole, complete: true }, changed: true };
  },
}));
vi.mock("@/lib/job-search/open-check", async (original) => ({
  ...(await original<typeof import("@/lib/job-search/open-check")>()),
  checkOpen: async (_: unknown, { now }: { now: Date }) => {
    steps.list.push("check");
    return { state: steps.state, checkedAt: now, atsRef: null, signals: { misses: 0, how: "test" }, text: steps.text };
  },
}));
// Nothing here may ask an AI.
vi.mock("@/lib/ai", () => ({
  getAiProvider: () => {
    throw new Error("No AI while screening.");
  },
}));

const now = new Date("2026-12-17T10:00:00Z");
const whole = (topic: string) => Array.from({ length: 30 }, (_, index) => `Line ${index} of the ${topic} job: you build ${topic} number ${index * 7} with our ${topic} team.`).join("\n");
const posting = (id: string, extra: Partial<FoundPosting> = {}): FoundPosting => ({
  source: "JSEARCH",
  externalId: id,
  title: "Data Engineer",
  company: `Company ${id}x`,
  place: "Madrid",
  remote: false,
  salary: "",
  postedAt: null,
  url: `https://jobs.example/${id}`,
  via: "",
  description: whole("pipelines"),
  complete: true,
  ...extra,
});
const store = ({ postedAt, ...found }: FoundPosting, extra: object = {}) => prisma().posting.create({ data: { ...found, postedAt: postedAt ? new Date(postedAt) : null, lastFoundAt: new Date("2026-12-01T00:00:00Z"), ...extra } });
const profile: FitProfile = { levels: { from: "junior", to: "mid" }, workplace: DEFAULT_WORKPLACE, city: "Madrid", country: "es", relevantMonths: 17 };
const screen = async (found: FoundPosting, extra: Partial<Parameters<typeof screenPosting>[1]> = {}) =>
  screenPosting(found, { profiles: [profile], query: { place: "Madrid", remoteOnly: false, country: "es" }, recent: await recentPostings(now), lookForOriginal: true, signal: new AbortController().signal, now, ...extra });

beforeEach(async () => {
  await resetDatabase(prisma());
  Object.assign(steps, { list: [], whole: null, state: "open", text: undefined });
});
afterAll(() => prisma().$disconnect());

describe("what a run finds out before spending AI (Xperia fork)", () => {
  it("looks at where and what level first, then for a copy, the text and whether it's open", async () => {
    await store(posting("a"));
    expect((await screen(posting("a"))).skip).toBeUndefined();
    expect(steps.list).toEqual(["enrich", "check"]);
    expect(await prisma().posting.findFirstOrThrow()).toMatchObject({ openState: "open", openCheckedAt: now });
    steps.list = [];
    expect((await screen(posting("b", { place: "Sevilla" }))).skip).toBe("place");
    expect((await screen(posting("c", { description: `${whole("x")}\nAt least 6 years of experience with data.` }))).skip).toBe("years");
    expect(steps.list).toEqual([]);
  });

  it("leaves out a closed one, and scores one it can't tell about", async () => {
    await store(posting("a"));
    steps.state = "closed";
    expect((await screen(posting("a"))).skip).toBe("closed");
    expect(await prisma().posting.findFirstOrThrow()).toMatchObject({ openState: "closed", closedAt: now });
    steps.state = "unknown";
    expect((await screen(posting("b"))).skip).toBeUndefined();
  });

  it("asks nothing about one a company's own board gave today, and remembers where it is", async () => {
    const found = posting("5", { source: "GREENHOUSE", url: "https://boards.greenhouse.io/acme/jobs/5" });
    await store(found, { lastFoundAt: now });
    expect((await screen(found)).skip).toBeUndefined();
    expect(steps.list).toEqual(["enrich"]);
    expect(await prisma().posting.findFirstOrThrow()).toMatchObject({ openState: "open", atsRef: "GREENHOUSE:acme:5" });
    // Found days ago, it's asked about like any other.
    await prisma().posting.updateMany({ data: { lastFoundAt: new Date("2026-12-10T00:00:00Z") } });
    await screen(found);
    expect(steps.list).toEqual(["enrich", "enrich", "check"]);
  });

  it("checks the whole text again for what its start didn't say", async () => {
    steps.whole = `${whole("pipelines")}\nMinimum 8 years of experience.`;
    expect((await screen(posting("a", { description: "The start…", complete: false }))).skip).toBe("years");
    expect(steps.list).toEqual(["enrich"]);
  });

  it("leaves out one with no text to judge, unless the check brought it", async () => {
    const bare = posting("a", { description: "30k · Full time", complete: false });
    expect((await screen(bare)).skip).toBe("no-text");
    steps.text = whole("pipelines");
    expect(await screen(bare)).toMatchObject({ posting: { description: steps.text, complete: true } });
  });

  it("leaves out the same job under another company's name, saying which, but never two copies each for the other", async () => {
    const first = posting("a", { company: "HBX Group" });
    const copy = posting("b", { company: "hotelbedsgroup", url: "https://other.example/b" });
    await store(first);
    await store(copy);
    // Neither has been looked at: both may be.
    expect((await screen(first)).skip).toBeUndefined();
    expect((await screen(copy)).skip).toBeUndefined();
    await prisma().agentCandidate.create({ data: { ...candidateData(first, { score: 50, reasons: [], redFlags: [] }), createdAt: new Date("2026-12-10T00:00:00Z") } });
    steps.list = [];
    expect((await screen(copy)).skip).toBe("duplicate");
    expect(steps.list).toEqual([]);
    expect((await prisma().posting.findFirstOrThrow({ where: { externalId: "b" } })).signals).toMatchObject({ sameAs: "JSEARCH:a" });
    // Another job with that title isn't it.
    expect((await screen(posting("c", { description: whole("bread") }))).skip).toBeUndefined();
  });

  it("compares with what was scored, saved or applied for in 60 days", async () => {
    await store(posting("saved"), { savedAt: now });
    await store(posting("old"), { savedAt: now, lastFoundAt: new Date("2026-09-01T00:00:00Z") });
    await store(posting("found"));
    await prisma().agentCandidate.create({ data: { ...candidateData(posting("scored"), { score: 1, reasons: [], redFlags: [] }), createdAt: now } });
    await prisma().agentCandidate.create({ data: { ...candidateData(posting("skipped"), { score: 1, reasons: [], redFlags: [] }), skipReason: "budget", createdAt: now } });
    expect((await recentPostings(now)).map((entry) => entry.key).toSorted()).toEqual(["JSEARCH:saved", "JSEARCH:scored"]);
  });
});

describe("the order of a run for older postings (Xperia fork)", () => {
  it("puts the ones like the target roles first, then those that can be checked", () => {
    const list = [posting("office", { title: "Office Manager" }), posting("ml", { title: "ML Engineer" }), posting("ai", { title: "AI Engineer" }), posting("ai2", { title: "Senior AI Engineer", url: "https://boards.greenhouse.io/acme/jobs/5" })];
    expect(byPromise(list, ["AI Engineer"]).map((entry) => entry.externalId)).toEqual(["ai2", "ai", "ml", "office"]);
    expect(byPromise(list, [])[0].externalId).toBe("ai2");
  });
});

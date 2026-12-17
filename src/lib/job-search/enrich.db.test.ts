import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { companyKey } from "@/lib/dedupe";
import { createTestClient, resetDatabase } from "@/test/db";

import { enrichPosting, needsText, textOf } from "./enrich";
import { isOriginalOf } from "./original";
import type { FoundPosting, SearchQuery } from "./search";

const db = vi.hoisted(() => ({ client: undefined as ReturnType<typeof createTestClient> | undefined }));
vi.mock("@/lib/prisma", async () => {
  const { createTestClient } = await import("@/test/db");
  db.client = createTestClient();
  return { prisma: db.client };
});
const prisma = () => db.client!;

// What the source, FreeHire and the employers' systems have; nothing here reaches a real site.
const web = vi.hoisted(() => ({
  whole: null as string | null,
  freehire: [] as unknown[],
  asked: [] as unknown[],
  on: ["FREEHIRE"] as string[],
  refs: {} as Record<string, unknown>,
  texts: {} as Record<string, string>,
  listed: {} as Record<string, string[]>,
  boards: {} as Record<string, unknown[]>,
}));
vi.mock("./find", () => ({
  fullText: vi.fn(async (posting: FoundPosting) => web.whole ?? (posting.description || null)),
  askSource: vi.fn(async (query: SearchQuery, options: unknown) => {
    web.asked.push([query, options]);
    return { ok: true, source: "FREEHIRE", postings: web.freehire, next: null };
  }),
}));
vi.mock("./config", () => ({ loadJobSearchConfig: async () => ({}), enabledPortals: () => web.on }));
vi.mock("./open-check", async () => {
  const { prisma } = await import("@/lib/prisma");
  return {
    addSignals: async ({ source, externalId }: FoundPosting, changes: object) => {
      const row = await prisma.posting.findFirst({ where: { source, externalId } });
      if (row) await prisma.posting.update({ where: { id: row.id }, data: { signals: { ...(row.signals as object), ...changes } } });
    },
    lookAt: async (ref: { system: string; board: string; id: string }) => ({ state: "open", text: web.texts[`${ref.system}:${ref.board}:${ref.id}`] }),
    readFreehire: async (slug: string) => ({ ref: web.refs[slug] ?? null }),
    listedBoards: async (system: string) => web.listed[system] ?? [],
    readBoard: async (system: string, board: string) => web.boards[`${system}:${board}`] ?? null,
    squashedName: (name: string) => companyKey(name.replace(/[-_.]+/g, " ")).replace(/ /g, ""),
  };
});

/** A whole posting about `topic`, long enough to judge and unlike another topic's. */
const whole = (topic: string) => Array.from({ length: 30 }, (_, index) => `Line ${index} of the ${topic} job: you build ${topic} number ${index * 7} with our ${topic} team.`).join("\n");
/** Nothing in common with it. */
const bread = "We bake sourdough before dawn and deliver loaves to forty cafés across town by bicycle. ".repeat(10);
const posting = (extra: Partial<FoundPosting> = {}): FoundPosting => ({
  source: "ADZUNA",
  externalId: "a",
  title: "Data Engineer",
  company: "Acme S.L.",
  place: "Madrid",
  remote: null,
  salary: "",
  postedAt: null,
  url: "https://www.adzuna.es/land/ad/1",
  via: "",
  description: whole("pipelines").slice(0, 300),
  complete: false,
  ...extra,
});
const store = ({ postedAt, ...found }: FoundPosting, extra: object = {}) => prisma().posting.create({ data: { ...found, postedAt: postedAt ? new Date(postedAt) : null, matchCompany: companyKey(found.company), ...extra } });
const stored = () => prisma().posting.findFirstOrThrow({ where: { source: "ADZUNA", externalId: "a" } });

beforeEach(async () => {
  await resetDatabase(prisma());
  Object.assign(web, { whole: null, freehire: [], asked: [], on: ["FREEHIRE"], refs: {}, texts: {}, listed: {}, boards: {} });
});
afterAll(() => prisma().$disconnect());

describe("a posting with its whole text (Xperia fork)", () => {
  it("asks for nothing when it has it", async () => {
    const found = posting({ description: whole("pipelines"), complete: true });
    expect(await enrichPosting(found, "es")).toEqual({ posting: found, changed: false, text: "full" });
    expect(web.asked).toEqual([]);
  });

  it("takes the source's own first, and keeps it with the posting", async () => {
    await store(posting());
    web.whole = whole("pipelines");
    expect(await enrichPosting(posting(), "es")).toMatchObject({ changed: true, text: "full", posting: { complete: true, description: web.whole } });
    expect(await stored()).toMatchObject({ complete: true, description: web.whole });
    expect(web.asked).toEqual([]);
  });

  it("looks for the employer's own for 300 characters of one, sending only its title and company", async () => {
    await store(posting());
    web.freehire = [
      posting({ source: "FREEHIRE", externalId: "other-job", title: "Data Engineer", company: "Contoso", description: bread }),
      posting({ source: "FREEHIRE", externalId: "copy", company: "Acme", via: "linkedin", description: `${whole("pipelines")} (copy)` }),
      posting({ source: "FREEHIRE", externalId: "own", company: "Acme", via: "greenhouse", description: whole("pipelines") }),
    ];
    web.refs = { own: { system: "GREENHOUSE", board: "acme", id: "123" } };
    expect(await enrichPosting(posting(), "es")).toMatchObject({ changed: true, text: "full", posting: { description: whole("pipelines") } });
    expect(web.asked).toEqual([[expect.objectContaining({ keywords: "Data Engineer Acme S.L.", place: "", country: "es" }), { source: "FREEHIRE" }]]);
    expect(await stored()).toMatchObject({ atsRef: "GREENHOUSE:acme:123", complete: true, signals: { lastSeenAt: expect.any(String) } });
  });

  it("doesn't take a posting at another level, elsewhere or with another text", async () => {
    const job = (extra: Partial<FoundPosting>) => [posting({ source: "FREEHIRE", externalId: "x", company: "Acme", description: whole("pipelines"), ...extra })];
    for (const extra of [{ title: "Senior Data Engineer" }, { title: "Backend Engineer" }, { place: "Barcelona" }, { description: bread }, { company: "Contoso", description: bread }]) {
      web.freehire = job(extra);
      expect(await enrichPosting(posting(), "es"), JSON.stringify(extra).slice(0, 60)).toMatchObject({ changed: false, text: "partial" });
    }
  });

  it("doesn't look again within a week when there was none", async () => {
    await store(posting());
    await enrichPosting(posting(), "es");
    expect((await stored()).signals).toMatchObject({ noOriginalAt: expect.any(String) });
    await enrichPosting(posting(), "es");
    expect(web.asked).toHaveLength(1);
    await prisma().posting.updateMany({ data: { signals: { noOriginalAt: new Date(Date.now() - 8 * 86_400_000).toISOString() } } });
    await enrichPosting(posting(), "es");
    expect(web.asked).toHaveLength(2);
  });

  it("asks FreeHire only when it's switched on, there's a country, and it's told to look", async () => {
    await enrichPosting(posting(), "es", { lookForOriginal: false });
    await enrichPosting(posting(), "");
    web.on = [];
    await enrichPosting(posting(), "es");
    expect(web.asked).toEqual([]);
  });

  it("finds it in the library, or on a board the user listed, before asking FreeHire", async () => {
    await store(posting({ source: "FREEHIRE", externalId: "seen", company: "Acme", url: "", description: "Short." }), { atsRef: "GREENHOUSE:acme:9" });
    web.texts = { "GREENHOUSE:acme:9": whole("pipelines") };
    expect(await enrichPosting(posting(), "es")).toMatchObject({ text: "full" });
    await prisma().posting.deleteMany();
    web.listed = { LEVER: ["contoso", "acme"] };
    web.boards = { "LEVER:acme": [posting({ source: "LEVER", externalId: "l", company: "Acme", url: "https://jobs.lever.co/acme/058166ca-bd65-42d6-9971-8da85de578bc", description: whole("pipelines"), complete: true })] };
    expect(await enrichPosting(posting(), "es")).toMatchObject({ text: "full" });
    expect(web.asked).toEqual([]);
  });

  it("leaves a dismissed posting trimmed", async () => {
    await store(posting({ description: "" }), { dismissedAt: new Date() });
    web.whole = whole("pipelines");
    expect((await enrichPosting(posting({ description: "" }), "es")).text).toBe("full");
    expect((await stored()).description).toBe("");
  });

  it("says when there's nothing to judge it by", () => {
    expect(textOf(posting({ description: "30k-40k · Full time" }))).toBe("none");
    expect(textOf(posting())).toBe("partial");
    expect(needsText(posting({ description: "Short.", complete: true }))).toBe(true);
  });
});

describe("the same job on the employer's site (Xperia fork)", () => {
  it("needs the company, unless there's enough of its text to tell", () => {
    const none = posting({ description: "" });
    const own = { title: "Data Engineer", company: "Acme", place: "Madrid, Spain", description: whole("pipelines") };
    expect(isOriginalOf(none, own)).toBe(true);
    expect(isOriginalOf(none, { ...own, company: "Contoso" })).toBe(false);
    // An agency's copy: another name, the same text.
    expect(isOriginalOf(posting(), { ...own, company: "Contoso" })).toBe(true);
    expect(isOriginalOf(none, { ...own, place: "Spain" })).toBe(true);
    // A title of one word fits too many.
    expect(isOriginalOf(posting({ title: "Engineer", description: "" }), own)).toBe(false);
  });
});

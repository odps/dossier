import { beforeEach, describe, expect, it, vi } from "vitest";

import { JobSearchError } from "./errors";
import { checkOpen, clearBoards, readBoard, type OpenCheck } from "./open-check";
import type { FoundPosting, SearchQuery } from "./search";

// What each system answers, by address; anything else isn't there. No test reaches a real site.
const web = vi.hoisted(() => ({
  answers: {} as Record<string, { status: number | null; json?: unknown; why?: string }>,
  asked: [] as string[],
  boards: {} as Record<string, unknown[] | Error>,
  downloads: [] as { id: string; query: unknown; boards: string; noStore?: boolean }[],
  robots: true,
  page: { ok: false, error: "x", status: 404 } as { ok: boolean; error?: string; status?: number },
  listed: {} as Record<string, string>,
}));
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/env", () => ({ env: {} }));
vi.mock("./ats-http", () => ({
  getPublicJson: vi.fn(async (url: string) => {
    web.asked.push(url);
    return web.answers[url] ?? { status: null, why: "unreachable" };
  }),
}));
vi.mock("@/lib/portals/adapters", () => ({
  builtInAdapter: (id: string) => ({
    search: async (query: SearchQuery, fields: { boards: string }, _next: null, context: { noStore?: boolean }) => {
      web.downloads.push({ id, query, boards: fields.boards, noStore: context.noStore });
      const board = web.boards[`${id}:${fields.boards}`] ?? new JobSearchError("key", "no such board");
      if (board instanceof Error) throw board;
      return { postings: board, next: null };
    },
  }),
}));
vi.mock("@/lib/startups/robots", () => ({ robotsAllowed: async () => web.robots }));
vi.mock("@/lib/posting-fetch", () => ({ fetchHtml: vi.fn(async () => web.page) }));
vi.mock("./config", () => ({
  loadJobSearchConfig: async () => ({}),
  portalSetup: (_: unknown, id: string) => ({ fields: { boards: web.listed[id] ?? "" } }),
  requestContext: () => ({}),
}));

const UUID = "058166ca-bd65-42d6-9971-8da85de578bc";
const OTHER = "1597a60e-cf50-4c70-bb0b-27f72e352e6a";
const now = new Date("2026-12-17T10:00:00Z");
const later = (hours: number) => new Date(now.getTime() + hours * 3_600_000);

const posting = (extra: Partial<FoundPosting> = {}): FoundPosting => ({
  source: "JSEARCH",
  externalId: "1",
  title: "Data Engineer",
  company: "Acme",
  place: "Madrid",
  remote: null,
  salary: "",
  postedAt: null,
  url: "",
  via: "",
  description: "",
  complete: false,
  ...extra,
});
/** The posting with what the last check left, as it's stored. */
const after = (found: FoundPosting, check: OpenCheck) => ({ ...found, signals: check.signals, openCheckedAt: check.checkedAt, atsRef: check.atsRef ? `${check.atsRef.system}:${check.atsRef.board}:${check.atsRef.id}` : "" });

beforeEach(() => {
  Object.assign(web, { answers: {}, asked: [], boards: {}, downloads: [], robots: true, page: { ok: false, error: "x", status: 404 }, listed: {} });
  clearBoards();
});

describe("a posting on Greenhouse", () => {
  const found = posting({ url: "https://boards.greenhouse.io/acme/jobs/123" });
  const job = "https://boards-api.greenhouse.io/v1/boards/acme/jobs/123";
  const board = "https://boards-api.greenhouse.io/v1/boards/acme/jobs";

  it("is open when it's there, with its whole text", async () => {
    web.answers[job] = { status: 200, json: { id: 123, content: "&lt;p&gt;Build &lt;b&gt;pipelines&lt;/b&gt;.&lt;/p&gt;&lt;ul&gt;&lt;li&gt;Python&lt;/li&gt;&lt;/ul&gt;" } };
    expect(await checkOpen(found, { now })).toEqual({
      state: "open",
      checkedAt: now,
      atsRef: { system: "GREENHOUSE", board: "acme", id: "123" },
      signals: { misses: 0, how: "greenhouse", lastSeenAt: now.toISOString() },
      text: "Build pipelines.\nPython",
    });
    expect(web.asked).toEqual([job]);
  });

  it("is closed when it isn't there and the board has other jobs", async () => {
    web.answers[job] = { status: 404, json: { error: "Job not found" } };
    web.answers[board] = { status: 200, json: { jobs: [{ id: 7 }] } };
    expect(await checkOpen(found, { now })).toMatchObject({ state: "closed" });
  });

  it("isn't closed by a board that's gone, empty, refuses or lists it all the same", async () => {
    web.answers[job] = { status: 404, json: { error: "Job not found" } };
    for (const answer of [{ status: 404, json: {} }, { status: 200, json: { jobs: [] } }, { status: 429, json: null }, { status: 200, json: { other: 1 } }, { status: null, why: "robots" }]) {
      web.answers[board] = answer;
      expect((await checkOpen(found, { now })).state, JSON.stringify(answer)).toBe("unknown");
    }
    web.answers[board] = { status: 200, json: { jobs: [{ id: 123 }] } };
    expect((await checkOpen(found, { now })).state).toBe("open");
  });

  it("can't tell from anything but a clear answer", async () => {
    web.answers[board] = { status: 200, json: { jobs: [{ id: 7 }] } };
    for (const answer of [{ status: 401, json: {} }, { status: 403, json: {} }, { status: 429, json: {} }, { status: 500, json: {} }, { status: 404, json: null }, { status: 200, json: { id: 9 } }, { status: 200, json: {} }, { status: null, why: "unreachable" }, { status: null, why: "robots" }]) {
      web.answers[job] = answer;
      expect((await checkOpen(found, { now })).state, JSON.stringify(answer)).toBe("unknown");
    }
  });
});

describe("a posting on Lever", () => {
  const found = posting({ url: `https://jobs.lever.co/acme/${UUID}` });
  const job = `https://api.lever.co/v0/postings/acme/${UUID}?mode=json`;
  const board = "https://api.lever.co/v0/postings/acme?mode=json&limit=1";
  const eu = `https://api.eu.lever.co/v0/postings/acme/${UUID}?mode=json`;

  it("is looked for at Lever's other address before it counts as gone", async () => {
    web.answers[job] = { status: 404, json: { ok: false } };
    web.answers[board] = { status: 200, json: [{ id: OTHER }] };
    web.answers[eu] = { status: 200, json: { id: UUID, descriptionPlain: "Build.", lists: [{ text: "You have", content: "<li>SQL</li>" }], additionalPlain: "Apply." } };
    expect(await checkOpen(found, { now })).toMatchObject({ state: "open", atsRef: { system: "LEVER_EU" }, text: "Build.\n\nYou have\nSQL\n\nApply." });
    web.answers[eu] = { status: 404, json: { ok: false } };
    expect((await checkOpen(found, { now })).state).toBe("closed");
    web.answers[board] = { status: 200, json: [] };
    expect((await checkOpen(found, { now })).state).toBe("unknown");
  });
});

describe("a posting on a board that's read whole", () => {
  const found = posting({ source: "ASHBY", externalId: UUID, url: `https://jobs.ashbyhq.com/acme/${UUID}`, complete: true });
  const other = posting({ source: "ASHBY", externalId: OTHER, url: `https://jobs.ashbyhq.com/acme/${OTHER}` });

  it("is open when the board has it, asking with no filter and keeping nothing", async () => {
    web.boards["ASHBY:acme"] = [other, { ...found, description: "All of it." }];
    expect(await checkOpen(found, { now })).toMatchObject({ state: "open", text: "All of it.", signals: { misses: 0, how: "board" } });
    expect(web.downloads).toEqual([{ id: "ASHBY", boards: "acme", noStore: true, query: expect.objectContaining({ keywords: "", place: "", country: "", postedWithin: "any", remoteOnly: false }) }]);
    // The company's other postings don't download it again.
    await checkOpen(other, { now });
    expect(web.downloads).toHaveLength(1);
  });

  it("is closed only when it's missing again another day", async () => {
    web.boards["ASHBY:acme"] = [other];
    const first = await checkOpen(found, { now });
    expect(first).toMatchObject({ state: "unknown", signals: { misses: 1 } });
    const sameDay = await checkOpen(after(found, first), { now: later(3) });
    expect(sameDay).toMatchObject({ state: "unknown", signals: { misses: 1 } });
    const nextDay = await checkOpen(after(found, sameDay), { now: later(27) });
    expect(nextDay).toMatchObject({ state: "closed", signals: { misses: 2 } });
    // Still missing: still closed. Back on the board: open, and it starts over.
    expect((await checkOpen(after(found, nextDay), { now: later(28) })).state).toBe("closed");
    web.boards["ASHBY:acme"] = [found, other];
    clearBoards();
    expect(await checkOpen(after(found, nextDay), { now: later(50) })).toMatchObject({ state: "open", signals: { misses: 0 } });
  });

  it("isn't closed by a board that's empty, fails or isn't there", async () => {
    const missed = after(found, { state: "unknown", checkedAt: now, atsRef: null, signals: { misses: 1, how: "board" } });
    for (const board of [[], new JobSearchError("unavailable", "down"), new JobSearchError("quota", "wait"), new JobSearchError("key", "no such board")]) {
      web.boards["ASHBY:acme"] = board;
      expect((await checkOpen(missed, { now: later(48) })).state).toBe("unknown");
    }
  });

  it("isn't closed when it was never seen on the board: it may be open by a private link", async () => {
    web.boards["ASHBY:acme"] = [other];
    const elsewhere = { ...found, source: "JSEARCH", signals: { misses: 1, how: "board" }, openCheckedAt: now };
    expect(await checkOpen(elsewhere, { now: later(48) })).toMatchObject({ state: "unknown", signals: { how: "not-listed" } });
    expect((await checkOpen({ ...elsewhere, signals: { misses: 1, how: "board", lastSeenAt: now.toISOString() } }, { now: later(48) })).state).toBe("closed");
  });

  it("is found by its link's id or the portal's own, whichever the board gives", async () => {
    // FreeHire knows Pinpoint's by number; the board's links have another id.
    web.boards["PINPOINT:acme"] = [posting({ source: "PINPOINT", externalId: "642755", url: `https://acme.pinpointhq.com/en/postings/${UUID}` })];
    for (const id of ["642755", UUID]) expect((await checkOpen({ ...posting(), atsRef: `PINPOINT:acme:${id}` }, { now })).state, id).toBe("open");
    // Teamtailor's own id is a UUID: the link's number is what counts.
    web.boards["TEAMTAILOR:acme"] = [posting({ source: "TEAMTAILOR", externalId: OTHER, url: "https://acme.teamtailor.com/jobs/8845258-data-engineer" })];
    expect((await checkOpen(posting({ url: "https://acme.teamtailor.com/jobs/8845258" }), { now })).state).toBe("open");
  });

  it("can't tell from a full hundred of Teamtailor's, or a company's own domain, or where robots.txt says no", async () => {
    const full = Array.from({ length: 100 }, (_, index) => posting({ source: "TEAMTAILOR", externalId: `u${index}`, url: `https://acme.teamtailor.com/jobs/${index + 1}` }));
    web.boards["TEAMTAILOR:acme"] = full;
    const gone = { ...posting({ source: "TEAMTAILOR", externalId: "x", url: "https://acme.teamtailor.com/jobs/8845258" }), signals: { misses: 1, how: "board" }, openCheckedAt: now };
    expect((await checkOpen(gone, { now: later(48) })).state).toBe("unknown");
    expect((await checkOpen({ ...posting(), atsRef: "TEAMTAILOR:careers.acme.example:1" }, { now })).state).toBe("unknown");
    expect(web.downloads).toHaveLength(1);
    web.robots = false;
    clearBoards();
    expect((await checkOpen(gone, { now: later(48) })).state).toBe("unknown");
    expect(web.downloads).toHaveLength(1);
  });

  it("asks Personio's own page before closing one its feed left out", async () => {
    web.boards["PERSONIO:acme"] = [posting({ source: "PERSONIO", externalId: "9", url: "https://acme.jobs.personio.de/job/9" })];
    const gone = { ...posting({ source: "PERSONIO", externalId: "1", url: "https://acme.jobs.personio.de/job/1" }), signals: { misses: 1, how: "board" }, openCheckedAt: now };
    web.page = { ok: true };
    expect((await checkOpen(gone, { now: later(48) })).state).toBe("unknown");
    web.page = { ok: false, error: "x", status: 503 };
    expect((await checkOpen(gone, { now: later(48) })).state).toBe("unknown");
    web.page = { ok: false, error: "x", status: 404 };
    expect((await checkOpen(gone, { now: later(48) })).state).toBe("closed");
  });

  it("knows whose board a short Workable link is from when the user listed it", async () => {
    web.listed.WORKABLE = "other\nacme-labs";
    web.boards["WORKABLE:acme-labs"] = [posting({ source: "WORKABLE", externalId: "3015007F1C", url: "https://apply.workable.com/j/3015007F1C" })];
    const short = posting({ source: "WORKABLE", externalId: "3015007F1C", url: "https://apply.workable.com/j/3015007F1C", company: "Acme-labs" });
    expect(await checkOpen(short, { now })).toMatchObject({ state: "open", atsRef: { system: "WORKABLE", board: "acme-labs", id: "3015007F1C" } });
  });

  it("doesn't guess between two listed boards with the company's name, nor on Personio", async () => {
    // On the wrong one, it would be missing, and closed the next day.
    web.listed.WORKABLE = "acme-labs\nacmelabs";
    const short = { ...posting({ source: "WORKABLE", externalId: "3015007F1C", url: "https://apply.workable.com/j/3015007F1C", company: "Acme Labs" }), signals: { misses: 1, how: "board", lastSeenAt: now.toISOString() }, openCheckedAt: now };
    expect(await checkOpen(short, { now: later(48) })).toMatchObject({ state: "unknown", atsRef: null });
    // A Personio posting can carry another company's name than its board's.
    web.listed.PERSONIO = "beta";
    const elsewhere = { ...posting({ source: "PERSONIO", externalId: "1", url: "https://acme.jobs.personio.com/job/1", company: "Beta" }), signals: { misses: 1, how: "board", lastSeenAt: now.toISOString() }, openCheckedAt: now };
    expect(await checkOpen(elsewhere, { now: later(48) })).toMatchObject({ state: "unknown", atsRef: null });
    expect(web.downloads).toEqual([]);
  });

  it("reads no board, Greenhouse's and Lever's too, where robots.txt says no", async () => {
    web.boards["GREENHOUSE:acme"] = [posting({ source: "GREENHOUSE" })];
    web.boards["LEVER:acme"] = [posting({ source: "LEVER" })];
    web.robots = false;
    expect([await readBoard("GREENHOUSE", "acme"), await readBoard("LEVER", "acme")]).toEqual([null, null]);
    expect(web.downloads).toEqual([]);
    web.robots = true;
    expect(await readBoard("GREENHOUSE", "acme")).toHaveLength(1);
  });
});

describe("a posting from FreeHire", () => {
  const found = posting({ source: "FREEHIRE", externalId: "data-engineer-acme-1a2b" });
  const address = "https://freehire.me/api/v1/jobs/data-engineer-acme-1a2b";
  const answer = (extra: object) => ({ status: 200, json: { data: { source: "greenhouse", external_id: "acme:123", description: "<p>All of it.</p>", closed_at: null, last_seen_at: "2026-12-17T08:00:00Z", reality: { class: "stale", age_days: 40, repost_count: 2 }, ...extra } } });
  const job = "https://boards-api.greenhouse.io/v1/boards/acme/jobs/123";

  it("is open when its crawler saw it lately, and says where the employer has it", async () => {
    web.answers[address] = answer({});
    expect(await checkOpen(found, { now })).toEqual({
      state: "open",
      checkedAt: now,
      atsRef: { system: "GREENHOUSE", board: "acme", id: "123" },
      signals: { misses: 0, how: "freehire", evergreen: false, ageDays: 40, reposts: 2, lastSeenAt: "2026-12-17T08:00:00.000Z" },
      text: "All of it.",
    });
    expect(web.asked).toEqual([address]);
  });

  it("is closed when it says so, unless the employer still has it", async () => {
    web.answers[address] = answer({ closed_at: "2026-12-16T00:00:00Z" });
    expect((await checkOpen(found, { now })).state).toBe("closed");
    web.answers[job] = { status: 200, json: { id: 123, content: "x" } };
    expect((await checkOpen(found, { now })).state).toBe("open");
  });

  it("asks the employer when its crawler hasn't seen it for days, and can't tell without an answer", async () => {
    web.answers[address] = answer({ last_seen_at: "2026-12-01T00:00:00Z" });
    expect((await checkOpen(found, { now })).state).toBe("unknown");
    web.answers[job] = { status: 200, json: { id: 123 } };
    expect((await checkOpen(found, { now })).state).toBe("open");
    web.answers[address] = { status: 404, json: {} };
    expect((await checkOpen(found, { now })).state).toBe("unknown");
    web.answers[address] = { status: 200, json: { data: {} } };
    expect((await checkOpen(found, { now })).state).toBe("unknown");
  });

  it("never asks for its link to the employer's page", async () => {
    web.answers[address] = answer({});
    await checkOpen({ ...found, url: "https://freehire.me/api/v1/go/data-engineer-acme-1a2b?src=web" }, { now });
    expect(web.asked.some((url) => url.includes("/go/"))).toBe(false);
  });
});

it("can't tell about a posting from nowhere it can ask, and keeps what was known", async () => {
  expect(await checkOpen({ ...posting({ url: "https://www.linkedin.com/jobs/view/1" }), signals: { misses: 0, how: "", sameAs: "JSEARCH:2" } }, { now })).toEqual({
    state: "unknown",
    checkedAt: now,
    atsRef: null,
    signals: { misses: 0, how: "none", sameAs: "JSEARCH:2" },
  });
  expect(web.asked).toEqual([]);
});

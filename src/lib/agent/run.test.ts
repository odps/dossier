import { describe, expect, it } from "vitest";

import { EMPTY_QUERY, type FoundPosting, type SearchQuery } from "@/lib/job-search/search";

import { allotPages, morePagesWanted, roundRobinPostings, wantsMorePages } from "./run";
import { extraSlots } from "./runs";
import type { SavedAgentSearch } from "./search";

const posting = (id: string, day: number, extra: Partial<FoundPosting> = {}): FoundPosting => ({
  source: "JSEARCH", externalId: id, title: id, company: "Company", place: "Berlin", remote: false,
  salary: "", postedAt: `2026-10-${day}T00:00:00Z`, url: `https://jobs.example/${id}`, via: "", description: "", complete: false, ...extra,
});
const ids = (pages: FoundPosting[][]) => roundRobinPostings(pages).map((posting) => posting.externalId);

describe("round-robin candidate order", () => {
  it("cycles searches in order, newest first within each, without mutating source pages", () => {
    const first = [posting("a-old", 10), posting("a-new", 20), posting("a-mid", 15)];
    const second = [posting("b-old", 11), posting("b-new", 19)];
    expect(ids([first, second])).toEqual(["a-new", "b-new", "a-mid", "b-old", "a-old"]);
    expect(first.map((posting) => posting.externalId)).toEqual(["a-old", "a-new", "a-mid"]);
    expect(second.map((posting) => posting.externalId)).toEqual(["b-old", "b-new"]);
  });

  it("skips overlapping URL identities without spending the second search's turn", () => {
    const shared = posting("shared", 20);
    const alias = posting("alias", 20, { source: "ADZUNA", url: `${shared.url}?utm_source=other` });
    expect(ids([[shared, posting("a", 19)], [alias, posting("b", 18)], [posting("c", 17)]])).toEqual(["shared", "b", "c", "a"]);
  });

  it("also dedupes source/id identities with different URLs and drains unequal or empty searches", () => {
    expect(ids([[], [posting("same", 20), posting("same", 19, { url: "https://other.example/alias" }), posting("b", 18)], [posting("c", 17)]])).toEqual(["same", "c", "b"]);
    expect(ids([[], []])).toEqual([]);
  });
});

describe("pages after the first (audit §3)", () => {
  const search = (id: string, postedWithin: SearchQuery["postedWithin"]) =>
    ({ id, name: id, query: { ...EMPTY_QUERY, keywords: id, country: "es", postedWithin }, enabled: true, sort: 0, profileId: null, allProfiles: false, createdAt: new Date(), updatedAt: new Date() }) satisfies SavedAgentSearch;
  const plan = [
    { search: search("recent", "3days"), portals: ["JSEARCH", "ADZUNA"] },
    { search: search("any", "any"), portals: ["JSEARCH"] },
    { search: search("week", "week"), portals: ["JSEARCH"] },
  ];

  it("are wanted only by searches of recent postings, a round at a time", () => {
    expect(wantsMorePages({ postedWithin: "any" })).toBe(false);
    expect(morePagesWanted(plan)).toEqual(["JSEARCH", "ADZUNA", "JSEARCH", "JSEARCH", "ADZUNA", "JSEARCH"]);
  });

  it("are wanted by every search in a run that also looks for older postings (Xperia fork)", () => {
    expect(wantsMorePages({ postedWithin: "any" }, true)).toBe(true);
    expect(morePagesWanted(plan, true)).toEqual(["JSEARCH", "ADZUNA", "JSEARCH", "JSEARCH", "JSEARCH", "ADZUNA", "JSEARCH", "JSEARCH"]);
    expect(Object.fromEntries([...allotPages(plan, ["JSEARCH", "JSEARCH"], true)].map(([id, pages]) => [id, Object.fromEntries(pages)]))).toEqual({ recent: { JSEARCH: 1 }, any: { JSEARCH: 1 } });
  });

  it("are reserved only while a request in the 24 hours stays free for Run now", () => {
    const now = new Date("2026-12-09T07:00:00Z");
    const ran = (hoursAgo: number, portals: string[]) => ({ at: new Date(now.getTime() - hoursAgo * 3_600_000).toISOString(), manual: false, message: "done", sourceRequests: portals.length, sourceRequestPortals: portals });
    expect(extraSlots([], now, ["JSEARCH"], ["JSEARCH", "JSEARCH"])).toEqual(["JSEARCH"]);
    expect(extraSlots([ran(2, ["JSEARCH"])], now, ["JSEARCH"], ["JSEARCH"])).toEqual([]);
    // A day later the old ones don't count.
    expect(extraSlots([ran(25, ["JSEARCH", "JSEARCH"])], now, ["JSEARCH"], ["JSEARCH"])).toEqual(["JSEARCH"]);
  });

  it("are shared out a round at a time from what the budget gave", () => {
    const allotted = allotPages(plan, ["JSEARCH", "ADZUNA"]);
    expect(Object.fromEntries([...allotted].map(([id, pages]) => [id, Object.fromEntries(pages)]))).toEqual({ recent: { JSEARCH: 1, ADZUNA: 1 } });
    const more = allotPages(plan, ["JSEARCH", "JSEARCH", "JSEARCH"]);
    expect(Object.fromEntries([...more].map(([id, pages]) => [id, Object.fromEntries(pages)]))).toEqual({ recent: { JSEARCH: 2 }, week: { JSEARCH: 1 } });
  });
});

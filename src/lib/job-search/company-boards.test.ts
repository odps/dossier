import { afterEach, describe, expect, it, vi } from "vitest";

import { json, stubFetch } from "@/lib/ai/test-http";
import { ashbyBoard, greenhouseBoard, leverBoard } from "@/test/job-search-fixtures";

import { builtInAdapter } from "@/lib/portals/adapters";

import { EMPTY_QUERY } from "./search";

// Companies' own boards (audit §3): the catalog's Greenhouse, Lever and Ashby
// configs, bundled. Each board the user lists is read whole and matched here.

vi.mock("@/lib/posting-fetch", () => ({ fetchPosting: vi.fn() }));

const query = { ...EMPTY_QUERY, keywords: "product designer", place: "Valencia", country: "es" };

afterEach(() => vi.unstubAllGlobals());

describe("companies' boards", () => {
  it("reads a Greenhouse board and keeps the postings in the place, or remote from Spain", async () => {
    const requests = stubFetch(() => json(greenhouseBoard));
    const page = await builtInAdapter("GREENHOUSE").search(query, { boards: "https://boards.greenhouse.io/huertadigital" }, null);
    expect(requests[0].url.href).toBe("https://boards-api.greenhouse.io/v1/boards/huertadigital/jobs?content=true");
    expect(page.postings.map((posting) => [posting.place, posting.remote])).toEqual([
      ["Valencia, Spain", null],
      ["Remote - Spain", true],
    ]);
    expect(page.postings[0]).toMatchObject({ source: "GREENHOUSE", company: "Huerta Digital", url: "https://job-boards.greenhouse.io/huertadigital/jobs/4012345", description: "Design our apps.", complete: true });
  });

  it("reads a Lever board, its company named from the board", async () => {
    const requests = stubFetch(() => json(leverBoard));
    const page = await builtInAdapter("LEVER").search(query, { boards: "naranjo" }, null);
    expect(requests[0].url.href).toBe("https://api.lever.co/v0/postings/naranjo?mode=json");
    expect(page.postings).toEqual([
      expect.objectContaining({ company: "Naranjo", place: "Valencia; Madrid", remote: false, postedAt: "2025-12-08T08:00:00.000Z", url: "https://jobs.lever.co/naranjo/5f1e2d3c-0000-4000-8000-000000000001" }),
    ]);
  });

  it("reads a board on Lever's EU servers at their own address, one at a time", async () => {
    const requests = stubFetch(() => json(leverBoard));
    const page = await builtInAdapter("LEVER_EU").search(query, { boards: "https://jobs.eu.lever.co/naranjo" }, null);
    expect(requests.map((request) => request.url.href)).toEqual(["https://api.eu.lever.co/v0/postings/naranjo?mode=json"]);
    expect(page.postings).toEqual([expect.objectContaining({ source: "LEVER_EU", company: "Naranjo", place: "Valencia; Madrid", remote: false })]);
  });

  it("reads an Ashby board with its pay", async () => {
    const requests = stubFetch(() => json(ashbyBoard));
    const page = await builtInAdapter("ASHBY").search(query, { boards: "albufera" }, null);
    expect(requests[0].url.href).toBe("https://api.ashbyhq.com/posting-api/job-board/albufera?includeCompensation=true");
    expect(page.postings).toEqual([expect.objectContaining({ title: "Product Designer", company: "Albufera", remote: true, salary: "€45K – €55K" })]);
  });
});

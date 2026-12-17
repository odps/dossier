import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { json, refused, stubFetch } from "@/lib/ai/test-http";

import { getPublicJson } from "./ats-http";

const robotsAllowed = vi.hoisted(() => vi.fn(async () => true));
vi.mock("@/lib/startups/robots", () => ({ robotsAllowed }));
vi.mock("@/lib/env", () => ({ env: {} }));

/** A host of its own for each test: the wait between requests is for each host. */
let host = 0;
const address = (path = "/jobs") => `https://api${++host}.example${path}`;

beforeEach(() => robotsAllowed.mockReset().mockResolvedValue(true));
afterEach(() => (vi.unstubAllGlobals(), vi.useRealTimers()));

describe("the hiring systems' public JSON (Xperia fork)", () => {
  it("says who's asking and gives the answer with its status", async () => {
    const requests = stubFetch(() => json({ jobs: [] }));
    expect(await getPublicJson(address())).toEqual({ status: 200, json: { jobs: [] } });
    expect(requests[0].headers.get("user-agent")).toContain("Dossier/");
    stubFetch(() => json({ error: "Job not found" }, { status: 404 }));
    expect(await getPublicJson(address())).toEqual({ status: 404, json: { error: "Job not found" } });
    stubFetch(() => new Response("<h1>Not found</h1>", { status: 404 }));
    expect(await getPublicJson(address())).toEqual({ status: 404, json: null });
  });

  it("asks nothing where robots.txt, or the site, doesn't allow it", async () => {
    const requests = stubFetch(() => json({}));
    robotsAllowed.mockResolvedValue(false);
    expect(await getPublicJson(address())).toEqual({ status: null, why: "robots" });
    robotsAllowed.mockResolvedValue(true);
    expect(await getPublicJson("https://www.linkedin.com/jobs/1")).toEqual({ status: null, why: "robots" });
    expect(await getPublicJson("https://freehire.me/api/v1/go/x")).toEqual({ status: null, why: "robots" });
    expect(requests).toHaveLength(0);
  });

  it("has no answer for a redirect, a failure, a page or something huge", async () => {
    stubFetch(() => new Response(null, { status: 302, headers: { location: "https://elsewhere.example" } }));
    expect(await getPublicJson(address())).toEqual({ status: null, why: "unreachable" });
    stubFetch(refused);
    expect(await getPublicJson(address())).toEqual({ status: null, why: "unreachable" });
    stubFetch(() => new Response("<html>"));
    expect(await getPublicJson(address())).toEqual({ status: null, why: "not-json" });
    stubFetch(() => json({ text: "x".repeat(6 * 1024 * 1024) }));
    expect(await getPublicJson(address())).toEqual({ status: null, why: "too-big" });
  });

  it("leaves a second between two requests to one host, not between two hosts", async () => {
    vi.useFakeTimers();
    const at: [string, number][] = [];
    stubFetch(({ url }) => (at.push([url.host, Date.now()]), json({})));
    const start = Date.now();
    const work = Promise.all([getPublicJson("https://one.example/1"), getPublicJson("https://one.example/2"), getPublicJson("https://two.example/1"), getPublicJson("https://one.example/3")]);
    await vi.advanceTimersByTimeAsync(5000);
    await work;
    expect(at.map(([name, when]) => [name, when - start])).toEqual([["one.example", 0], ["two.example", 0], ["one.example", 1000], ["one.example", 2000]]);
  });

  it("doesn't ask once it's cancelled", async () => {
    const requests = stubFetch(() => json({}));
    expect(await getPublicJson(address(), { signal: AbortSignal.abort() })).toEqual({ status: null, why: "unreachable" });
    expect(requests).toHaveLength(0);
  });
});

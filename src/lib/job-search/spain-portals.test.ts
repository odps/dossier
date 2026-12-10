import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { json, stubFetch } from "@/lib/ai/test-http";
import { builtInAdapter } from "@/lib/portals/adapters";
import {
  boeFeed,
  careerjetAnswer,
  careerjetLocations,
  fourDayWeekAnswer,
  gemPosts,
  jobspressoFeed,
  joobleAnswer,
  manatalJobs,
  personioFeed,
  pinpointPostings,
  remoteFirstJobsFeed,
  remotiveFeed,
  teamtailorFeed,
  ticjobFeed,
  weWorkRemotelyFeed,
  workableAccount,
  workingNomadsAnswer,
} from "@/test/spain-portal-fixtures";

import { clearJobSearchCache } from "./cache";
import { JobSearchError } from "./errors";
import { EMPTY_QUERY, type SearchQuery } from "./search";
import { attributionHref, SOURCE_INFO } from "./sources";

// The portals this fork adds (docs/portales-es.md), each against a saved
// answer in its own shape: what it asks, and the postings it reads.

const fetchPosting = vi.hoisted(() => vi.fn());
vi.mock("@/lib/posting-fetch", () => ({ fetchPosting, guardedLookup: vi.fn() }));
// The job alert emails' adapter is loaded with the others; it never runs here.
vi.mock("@/lib/job-alerts/source", () => ({ EMAIL_ALERTS: "EMAIL_ALERTS", emailAlertsAdapter: { id: "EMAIL_ALERTS" } }));

const now = new Date("2026-12-10T12:00:00Z");
const valencia: SearchQuery = { ...EMPTY_QUERY, keywords: "desarrollador", place: "Valencia", country: "es", radiusKm: 25, postedWithin: "week" };
const xml = (body: string | Buffer, type = "application/rss+xml; charset=utf-8") =>
  new Response(typeof body === "string" ? body : new Uint8Array(body), { headers: { "content-type": type } });

beforeEach(() => clearJobSearchCache());
afterEach(() => {
  vi.unstubAllGlobals();
  fetchPosting.mockReset();
});

describe("Jooble", () => {
  const jooble = builtInAdapter("JOOBLE");

  it("POSTs the search as JSON to its API with the key in the path, as its documentation says", async () => {
    const requests = stubFetch(() => json(joobleAnswer));
    const page = await jooble.search(valencia, { key: "jooble-key" }, null);
    const [{ url, method, body, headers }] = requests;
    expect(url.href).toBe("https://jooble.org/api/jooble-key");
    expect(method).toBe("POST");
    expect(headers.get("content-type")).toBe("application/json");
    expect(body).toEqual({ keywords: "desarrollador", location: "Valencia", radius: "26", page: "1", ResultOnPage: "20" });
    expect(page.next).toBe("page:2");
    expect(page.postings).toEqual([
      expect.objectContaining({
        source: "JOOBLE",
        externalId: "-771234567890123",
        title: "Desarrollador/a Frontend React",
        company: "Huerta Digital",
        place: "València, Comunidad Valenciana",
        salary: "30.000 € - 38.000 € al año",
        via: "infojobs.net",
        url: "https://es.jooble.org/desc/-771234567890123?ckey=frontend",
        complete: false,
      }),
    ]);
  });

  it("asks all of Spain for remote work, and keeps its key out of the log", async () => {
    const requests = stubFetch(() => json({ error: "bad key" }, { status: 403 }));
    const error = await jooble.search({ ...valencia, place: "", remoteOnly: true }, { key: "jooble-key" }, null).catch((caught: unknown) => caught);
    expect(requests[0].body).toMatchObject({ keywords: "desarrollador teletrabajo", location: "España" });
    expect(error).toBeInstanceOf(JobSearchError);
    expect((error as JobSearchError).problem).toBe("key");
    expect((error as JobSearchError).detail).toContain("/api/…: HTTP 403");
    expect((error as JobSearchError).detail).not.toContain("jooble-key");
  });

  it("credits Jooble", () => {
    expect(SOURCE_INFO.JOOBLE).toMatchObject({ attribution: "Jobs by Jooble", countries: ["es"], quotaPeriod: "today", keyUrl: "https://jooble.org/api/about" });
  });
});

describe("Careerjet", () => {
  const careerjet = builtInAdapter("CAREERJET");

  it("asks in Spanish for Spain, signed with the key and no password, with the IP address its terms ask for", async () => {
    const requests = stubFetch(() => json(careerjetAnswer));
    const page = await careerjet.search({ ...valencia, sort: "date" }, { key: "cj-key", userIp: "203.0.113.7" }, null);
    const [{ url, headers }] = requests;
    expect(`${url.origin}${url.pathname}`).toBe("https://search.api.careerjet.net/v4/query");
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      locale_code: "es_ES",
      keywords: "desarrollador",
      location: "Valencia",
      radius: "25",
      sort: "date",
      page_size: "50",
      offset: "0",
      user_ip: "203.0.113.7",
    });
    expect(headers.get("authorization")).toBe(`Basic ${Buffer.from("cj-key:").toString("base64")}`);
    expect(page.next).toBe("offset:50");
    expect(page.postings[0]).toMatchObject({ title: "Programador/a Java", company: "Naranjo Software", place: "Paterna, Valencia", via: "www.tecnoempleo.com", postedAt: "2026-12-08T09:00:00.000Z" });
  });

  it("finds nothing when the place is ambiguous", async () => {
    stubFetch(() => json(careerjetLocations));
    expect((await careerjet.search(valencia, { key: "cj-key", userIp: "203.0.113.7" }, null)).postings).toEqual([]);
  });
});

describe("Ticjob", () => {
  it("asks its RSS feed for the words, and keeps the jobs in the place or remote", async () => {
    const requests = stubFetch(() => xml(ticjobFeed));
    const page = await builtInAdapter("TICJOB").search(valencia, {}, null, { now });
    expect(requests[0].url.href).toBe("https://ticjob.es/esp/rss?keywords=desarrollador&keywords_options=AND&numResult=50");
    expect(page.postings).toEqual([
      expect.objectContaining({
        title: "Desarrollador/a Backend Python (Híbrido)",
        company: "Albufera Tech",
        place: "Valencia,Valencia,46001,ES",
        url: "https://ticjob.es/esp/trabajo/desarrollador-backend-python/70001",
        complete: false,
      }),
      // Remote, from "(Remoto)" in its title: its place doesn't matter.
      expect.objectContaining({ title: "Desarrollador/a Java (Remoto)", company: "Naranjo Software", remote: true }),
    ]);
  });
});

describe("the BOE", () => {
  const boe = builtInAdapter("BOE");

  it("reads its ISO-8859-1 feed, and finds a council's call by the place in its title", async () => {
    const requests = stubFetch(() => xml(Buffer.from(boeFeed, "latin1"), "text/xml; charset=ISO-8859-1"));
    const page = await boe.search({ ...valencia, keywords: "informática" }, {}, null, { now });
    expect(requests[0].url.href).toBe("https://www.boe.es/rss/boe.php?s=2B");
    expect(page.postings).toEqual([
      expect.objectContaining({
        source: "BOE",
        externalId: "https://www.boe.es/diario_boe/txt.php?id=BOE-A-2026-90001",
        company: "ADMINISTRACIÓN LOCAL",
        place: "España",
        remote: false,
        postedAt: "2026-12-09T23:00:00.000Z",
      }),
    ]);
    expect(page.postings[0].title).toContain("Ayuntamiento de Alboraia (Valencia/València)");
  });

  it("gives every call in Spain to a search without a place, and credits the BOE as it asks", async () => {
    stubFetch(() => xml(Buffer.from(boeFeed, "latin1"), "text/xml"));
    const page = await boe.search({ ...valencia, place: "", keywords: "informática" }, {}, null, { now });
    expect(page.postings.map((posting) => posting.company)).toEqual(["ADMINISTRACIÓN LOCAL", "MINISTERIO PARA LA TRANSFORMACIÓN DIGITAL"]);
    expect(SOURCE_INFO.BOE.attribution).toBe("Fuente de los datos: Agencia Estatal Boletín Oficial del Estado");
    expect(attributionHref("BOE", "https://www.boe.es/diario_boe/txt.php?id=BOE-A-2026-90001")).toBe("https://www.boe.es");
  });
});

describe("4 Day Week", () => {
  it("asks for the country by its name, and remote work when asked", async () => {
    const requests = stubFetch(() => json(fourDayWeekAnswer));
    const page = await builtInAdapter("FOURDAYWEEK").search({ ...valencia, keywords: "backend", remoteOnly: true }, {}, null);
    expect(Object.fromEntries(requests[0].url.searchParams)).toEqual({ q: "backend", country: "Spain", work_arrangement: "remote", limit: "50", page: "1" });
    expect(page.postings[0]).toMatchObject({ title: "Backend Engineer", company: "Albufera", place: "Spain", remote: true, complete: true });
    expect(page.postings[0].description).toContain("Albufera builds tools for farmers.");
  });
});

describe("the remote boards' feeds", () => {
  const remote: SearchQuery = { ...EMPTY_QUERY, keywords: "frontend developer", country: "es", postedWithin: "week" };

  it("read Remotive's RSS feed, not its API, and keep what can be done from Spain", async () => {
    const requests = stubFetch(() => xml(remotiveFeed));
    const page = await builtInAdapter("REMOTIVE").search({ ...remote, keywords: "" }, {}, null, { now });
    expect(requests[0].url.href).toBe("https://remotive.com/remote-jobs/feed");
    expect(page.postings).toEqual([expect.objectContaining({ externalId: "3000001", title: "Senior Frontend Developer", company: "Huerta Digital", place: "Europe", remote: true })]);
    expect(SOURCE_INFO.REMOTIVE.attribution).toBe("Jobs from Remotive");
  });

  it("split We Work Remotely's titles into the company and the job", async () => {
    stubFetch(() => xml(weWorkRemotelyFeed));
    const page = await builtInAdapter("WEWORKREMOTELY").search(remote, {}, null, { now });
    expect(page.postings).toEqual([expect.objectContaining({ title: "Senior Frontend Developer", company: "Albufera", place: "Anywhere in the World", description: "React and TypeScript." })]);
  });

  it("read Working Nomads' jobs API", async () => {
    stubFetch(() => json(workingNomadsAnswer));
    const page = await builtInAdapter("WORKINGNOMADS").search(remote, {}, null, { now });
    expect(page.postings).toEqual([expect.objectContaining({ externalId: "https://www.workingnomads.com/job/go/4000001/", company: "Naranjo", place: "Europe" })]);
  });

  it("read the Remote First Jobs feed for the field chosen", async () => {
    const requests = stubFetch(() => xml(remoteFirstJobsFeed));
    const page = await builtInAdapter("REMOTEFIRSTJOBS").search(remote, { feed: "data" }, null, { now });
    expect(requests[0].url.href).toBe("https://remotefirstjobs.com/rss/jobs/data.rss");
    // "Role · places at Company": the places stay with the role, which says where it can be done from.
    expect(page.postings).toEqual([expect.objectContaining({ title: "Senior Frontend Developer · Spain, Portugal", company: "Huerta Digital" })]);
  });

  it("read Jobspresso's company and region from its feed", async () => {
    stubFetch(() => xml(jobspressoFeed));
    const page = await builtInAdapter("JOBSPRESSO").search(remote, {}, null, { now });
    expect(page.postings).toEqual([
      expect.objectContaining({ title: "Senior Frontend Developer – Design Systems", company: "Albufera", place: "Europe", description: "Whole text about the design system." }),
    ]);
  });
});

describe("more companies' boards", () => {
  const designer: SearchQuery = { ...EMPTY_QUERY, keywords: "product designer", place: "Valencia", country: "es" };

  it("read a Workable account through its documented widget endpoint", async () => {
    const requests = stubFetch(() => json(workableAccount));
    const page = await builtInAdapter("WORKABLE").search(designer, { boards: "albufera" }, null, { now });
    expect(requests[0].url.href).toBe("https://apply.workable.com/api/v1/widget/accounts/albufera?details=true");
    expect(page.postings).toEqual([
      expect.objectContaining({ externalId: "A1B2C3D4E5", company: "Albufera", place: "Valencia, Valencian Community, Spain", remote: false, postedAt: "2026-12-07T00:00:00.000Z", description: "Design our apps.", complete: true }),
    ]);
  });

  it("read a Personio careers site's XML feed, on the company's own name there", async () => {
    const requests = stubFetch(() => xml(personioFeed, "text/xml"));
    const page = await builtInAdapter("PERSONIO").search(designer, { boards: "naranjo" }, null, { now });
    expect(requests[0].url.href).toBe("https://naranjo.jobs.personio.de/xml?language=es");
    expect(page.postings).toEqual([
      expect.objectContaining({ externalId: "2900001", title: "Product Designer (m/f/d)", company: "Naranjo Software S.L.", place: "Valencia; Madrid", url: "https://naranjo.jobs.personio.de/job/2900001", description: "Design our apps." }),
    ]);
  });

  it("read a Teamtailor careers site's RSS feed", async () => {
    const requests = stubFetch(() => xml(teamtailorFeed));
    const page = await builtInAdapter("TEAMTAILOR").search(designer, { boards: "albufera" }, null, { now });
    expect(requests[0].url.href).toBe("https://albufera.teamtailor.com/jobs.rss?per_page=100");
    expect(page.postings).toEqual([expect.objectContaining({ company: "Albufera", place: "Valencia", remote: false, url: "https://albufera.teamtailor.com/jobs/6000001-product-designer" })]);
  });

  it("read Gem's, Pinpoint's and Manatal's public job lists", async () => {
    const requests = stubFetch(({ url }) => json(url.hostname === "api.gem.com" ? gemPosts : url.hostname.endsWith("pinpointhq.com") ? pinpointPostings : manatalJobs));
    const gem = await builtInAdapter("GEM").search(designer, { boards: "huerta" }, null, { now });
    const pinpoint = await builtInAdapter("PINPOINT").search({ ...designer, place: "" }, { boards: "naranjo" }, null, { now });
    const manatal = await builtInAdapter("MANATAL").search(designer, { boards: "albufera" }, null, { now });
    expect(requests.map(({ url }) => url.href)).toEqual([
      "https://api.gem.com/job_board/v0/huerta/job_posts/",
      "https://naranjo.pinpointhq.com/postings.json",
      "https://api.manatal.com/open/v3/career-page/albufera/jobs/?page_size=100",
    ]);
    expect(gem.postings).toEqual([expect.objectContaining({ company: "Huerta", place: "Valencia, Spain", remote: false, postedAt: "2026-12-05T00:36:12.573Z" })]);
    expect(pinpoint.postings).toEqual([expect.objectContaining({ remote: true, salary: "EUR 40,000–50,000 a year", description: "Design our apps.\n\nOwn the design system" })]);
    expect(manatal.postings).toEqual([expect.objectContaining({ externalId: "L9Y69V66", place: "Valencia, Valencia, Spain", url: "https://www.careers-page.com/albufera/job/L9Y69V66" })]);
  });

  it("reach only the vendor's own names for a company", async () => {
    const requests = stubFetch(() => xml(teamtailorFeed));
    const page = await builtInAdapter("TEAMTAILOR").search(designer, { boards: "albufera\nevil.example.com/x" }, null, { now });
    // "evil.example.com/x" isn't a name: it's left out, and nothing outside teamtailor.com is asked.
    expect(requests.every(({ url }) => url.hostname.endsWith(".teamtailor.com"))).toBe(true);
    expect(page.postings).toHaveLength(1);
  });
});

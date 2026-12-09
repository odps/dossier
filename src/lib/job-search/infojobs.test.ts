import { afterEach, describe, expect, it, vi } from "vitest";

import { json, stubFetch } from "@/lib/ai/test-http";
import { infojobsOffer, infojobsPage } from "@/test/job-search-fixtures";

import { builtInAdapter } from "@/lib/portals/adapters";

import { JobSearchError } from "./errors";
import { EMPTY_QUERY } from "./search";

// InfoJobs (audit §3, priority 7): its official API, with the user's own
// client ID and secret, sent as HTTP basic access to api.infojobs.net only.

const infojobs = builtInAdapter("INFOJOBS");

const fetchPosting = vi.hoisted(() => vi.fn());
vi.mock("@/lib/posting-fetch", () => ({ fetchPosting }));

const query = { ...EMPTY_QUERY, keywords: "desarrollador frontend", place: "València", country: "es", radiusKm: 25 as const, postedWithin: "3days" as const };
const credentials = { clientId: "client-1", secret: "s3cret" };

afterEach(() => {
  vi.unstubAllGlobals();
  fetchPosting.mockReset();
});

describe("InfoJobs search", () => {
  it("asks the offer list around the city, newest first, signed with the client ID and secret", async () => {
    const requests = stubFetch(() => json(infojobsPage));
    await infojobs.search(query, credentials, null);
    const [{ url, headers }] = requests;
    expect(`${url.origin}${url.pathname}`).toBe("https://api.infojobs.net/api/9/offer");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      q: "desarrollador frontend",
      city: "valencia",
      // No three days there: a week, and the rest is left out here (postedRecently).
      sinceDate: "_7_DAYS",
      order: "updated-desc",
      maxResults: "50",
      page: "1",
    });
    expect(headers.get("authorization")).toBe(`Basic ${Buffer.from("client-1:s3cret").toString("base64")}`);
  });

  it("asks for remote work only in all of Spain, by relevance when asked, and the next page", async () => {
    const requests = stubFetch(() => json(infojobsPage));
    await infojobs.search({ ...query, remoteOnly: true, postedWithin: "any", sort: "relevance" }, credentials, "page:2");
    const [{ url }] = requests;
    expect(url.searchParams.get("teleworking")).toBe("solo-teletrabajo");
    expect(url.searchParams.has("city")).toBe(false);
    expect(url.searchParams.has("sinceDate")).toBe(false);
    expect(url.searchParams.get("order")).toBe("relevancia-desc");
    expect(url.searchParams.get("page")).toBe("2");
  });

  it("maps offers to the shared shape, marked incomplete", async () => {
    stubFetch(() => json(infojobsPage));
    const page = await infojobs.search(query, credentials, null);
    expect(page.next).toBe("page:2");
    expect(page.postings).toEqual([
      {
        source: "INFOJOBS",
        externalId: "a1b2c3d4e5f6",
        title: "Desarrollador/a Frontend React",
        company: "Huerta Digital, S.L.",
        place: "Paterna, Valencia/València",
        remote: false,
        salary: "30.000€ - 38.000€ Bruto/año",
        postedAt: "2026-12-08T09:30:00.000Z",
        url: "https://www.infojobs.net/paterna/desarrollador-frontend-react/of-ia1b2c3d4e5f6",
        via: "",
        description: "Al menos 2 años de experiencia con React y TypeScript.",
        complete: false,
      },
      expect.objectContaining({ externalId: "b2c3d4e5f6a1", company: "Naranjo Software SA", place: "Madrid, Madrid", remote: true, salary: "" }),
      // A link that isn't a web address and a date that isn't one read as none.
      expect.objectContaining({ externalId: "c3d4e5f6a1b2", url: "", postedAt: null, remote: false }),
    ]);
  });

  it("reads a posting's whole text from the offer, signed too", async () => {
    stubFetch(() => json(infojobsPage));
    const [first] = (await infojobs.search(query, credentials, null)).postings;
    const asked = stubFetch(() => json(infojobsOffer));
    const text = await infojobs.details(first, credentials);
    expect(`${asked[0].url.origin}${asked[0].url.pathname}`).toBe("https://api.infojobs.net/api/7/offer/a1b2c3d4e5f6");
    expect(asked[0].headers.get("authorization")).toMatch(/^Basic /);
    expect(text).toBe("Buscamos una persona para nuestro equipo de producto.\nTrabajarás con diseño.\n\nAl menos 2 años con React.\n\nExperiencia con Next.js.");
    expect(fetchPosting).not.toHaveBeenCalled();
  });

  it("says a refused client ID or secret is the key's fault", async () => {
    stubFetch(() => new Response("", { status: 401 }));
    await expect(infojobs.search(query, credentials, null)).rejects.toMatchObject({ problem: "key" });
    await expect(infojobs.search(query, credentials, null)).rejects.toBeInstanceOf(JobSearchError);
  });
});

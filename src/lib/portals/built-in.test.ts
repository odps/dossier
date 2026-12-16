import { describe, expect, it } from "vitest";

import { JOB_SOURCES } from "@/lib/job-search/search";
import { attributionHref, postingPage, SOURCE_INFO } from "@/lib/job-search/sources";

import { BUILT_IN_PORTALS } from "./built-in";
import adzuna from "./built-in/adzuna.json";
import { parsePortalConfig } from "./format";

describe("the built-in portals", () => {
  it("are the sources Settings lists, in its order, each a valid config", () => {
    expect(BUILT_IN_PORTALS.map((config) => config.id)).toEqual([...JOB_SOURCES]);
    for (const config of BUILT_IN_PORTALS) expect(parsePortalConfig(config)).toMatchObject({ ok: true });
  });

  it("never name an environment variable or a host outside their own", () => {
    for (const config of BUILT_IN_PORTALS) expect(JSON.stringify(config)).not.toMatch(/DOSSIER_|process\.env/);
  });

  it("give Find jobs and Settings what they showed before", () => {
    expect(SOURCE_INFO.ADZUNA).toMatchObject({ name: "Adzuna", quotaPeriod: "today", attribution: "Jobs by Adzuna", radius: true });
    expect(SOURCE_INFO.ADZUNA.countries).toHaveLength(19);
    expect(SOURCE_INFO.JSEARCH).toMatchObject({ quotaPeriod: "this month", attribution: null, attributionLink: null, countries: null });
    expect(SOURCE_INFO.FREEHIRE).toMatchObject({ attribution: "Jobs by FreeHire", attributionLink: null, radius: false });
    expect(SOURCE_INFO.ARBEITSAGENTUR).toMatchObject({ countries: ["de"], keyUrl: null });
  });

  it("add InfoJobs for Spain and the companies' boards everywhere (audit §3)", () => {
    expect(SOURCE_INFO.INFOJOBS).toMatchObject({ name: "InfoJobs", countries: ["es"], radius: false, attribution: "Jobs by InfoJobs" });
    for (const id of ["GREENHOUSE", "LEVER", "ASHBY"]) expect(SOURCE_INFO[id]).toMatchObject({ countries: null, keyUrl: null });
    // InfoJobs' keys only ever go to its API, as basic access.
    const infojobs = BUILT_IN_PORTALS.find((config) => config.id === "INFOJOBS")!;
    expect(infojobs.hosts).toEqual(["api.infojobs.net"]);
    expect(infojobs.basicAuth).toEqual({ user: "{fields.clientId}", password: "{fields.secret}" });
  });

  it("link Adzuna's credit to its site for the posting's country, and to nowhere else", () => {
    expect(adzuna.credit.localHosts).toBe("www.adzuna.*");
    expect(attributionHref("ADZUNA", "https://www.adzuna.de/details/1")).toBe("https://www.adzuna.de");
    expect(attributionHref("ADZUNA", "https://www.adzuna.com.au/details/1")).toBe("https://www.adzuna.com.au");
    expect(attributionHref("ADZUNA", "https://www.adzuna.co.uk/details/1")).toBe("https://www.adzuna.co.uk");
    expect(attributionHref("ADZUNA", "https://www.adzuna.evil.example/x")).toBe("https://www.adzuna.co.uk");
    expect(attributionHref("ADZUNA", "http://www.adzuna.de/details/1")).toBe("https://www.adzuna.co.uk");
    expect(attributionHref("FREEHIRE", "https://freehire.me/x")).toBeNull();
  });

  it("add every other allowed source, each crediting its portal as its terms ask (docs/portales-es.md)", () => {
    const credits = Object.fromEntries(BUILT_IN_PORTALS.map((config) => [config.id, config.credit?.text ?? null]));
    expect(credits).toMatchObject({
      JOOBLE: "Jobs by Jooble",
      CAREERJET: "Jobs by Careerjet",
      TICJOB: "Jobs from ticjob.es",
      BOE: "Fuente de los datos: Agencia Estatal Boletín Oficial del Estado",
      FOURDAYWEEK: "Jobs from 4 Day Week",
      HIMALAYAS: "Jobs from Himalayas",
      REMOTIVE: "Jobs from Remotive",
      REMOTEOK: "Jobs from Remote OK",
      WEWORKREMOTELY: "Jobs from We Work Remotely",
      WORKINGNOMADS: "Jobs from Working Nomads",
      REMOTEFIRSTJOBS: "Jobs from Remote First Jobs",
      JOBICY: "Jobs from Jobicy",
      JOBSPRESSO: "Jobs from Jobspresso",
    });
    // Keys go only where the portal's documentation says: Jooble's in its path, Careerjet's as basic access.
    const config = (id: string) => BUILT_IN_PORTALS.find((entry) => entry.id === id)!;
    expect(config("JOOBLE")).toMatchObject({ hosts: ["jooble.org"], search: { url: "{base}/{fields.key}", method: "POST" } });
    expect(config("CAREERJET")).toMatchObject({ hosts: ["search.api.careerjet.net"], basicAuth: { user: "{fields.key}" } });
    // Remotive's robots.txt keeps robots off /api/: its RSS feed instead.
    expect(config("REMOTIVE").search.url).toBe("{base}/remote-jobs/feed");
    // A company's own name on its vendor, and nothing else.
    expect(config("TEAMTAILOR").hosts).toEqual(["*.teamtailor.com"]);
    expect(config("PERSONIO").hosts).toEqual(["*.jobs.personio.de"]);
    expect(config("LEVER_EU").hosts).toEqual(["api.eu.lever.co"]);
    expect(config("PINPOINT").hosts).toEqual(["*.pinpointhq.com"]);
    // Nothing reads Tecnoempleo, LinkedIn, Indeed or Glassdoor: their alerts and links instead.
    const reached = BUILT_IN_PORTALS.flatMap((entry) => entry.hosts).join(" ");
    expect(reached).not.toMatch(/tecnoempleo|linkedin|indeed|glassdoor|infoempleo|talent\.com|smartrecruiters|landing\.jobs|domestika|welcometothejungle/);
  });

  it("link a BA posting to its own page on arbeitsagentur.de", () => {
    expect(postingPage({ source: "ARBEITSAGENTUR", externalId: "10000-123/X" })).toBe("https://www.arbeitsagentur.de/jobsuche/jobdetail/10000-123%2FX");
    expect(postingPage({ source: "JSEARCH", externalId: "a" })).toBeNull();
  });
});

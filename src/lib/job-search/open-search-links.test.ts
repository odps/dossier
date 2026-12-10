import { describe, expect, it } from "vitest";

import { openSearchLinks } from "./open-search-links";
import { EMPTY_QUERY } from "./search";

// The same search on the portals Dossier can't read (Xperia fork): links the user opens.

const java = { ...EMPTY_QUERY, keywords: "java", place: "Valencia", country: "es", postedWithin: "week" as const };
const byName = (query: Parameters<typeof openSearchLinks>[0]) => Object.fromEntries(openSearchLinks(query).map((link) => [link.name, link.url]));

describe("open search links", () => {
  it("fill each portal's own search page with the words, the place and how recent", () => {
    const links = byName(java);
    expect(links.LinkedIn).toBe("https://www.linkedin.com/jobs/search/?keywords=java&location=Valencia&f_TPR=r604800");
    expect(links.Indeed).toBe("https://es.indeed.com/jobs?q=java&l=Valencia&fromage=7");
    expect(links.Tecnoempleo).toBe("https://www.tecnoempleo.com/ofertas-trabajo/?te=java");
    expect(links.Infoempleo).toBe("https://www.infoempleo.com/trabajo/?search=java&region=Valencia");
    expect(links["Talent.com"]).toBe("https://es.talent.com/jobs?k=java&l=Valencia");
    expect(links.EURES).toContain("keywordsEverywhere=java&locationCodes=es");
    expect(Object.keys(links)).toEqual(expect.arrayContaining(["InfoJobs", "Glassdoor", "Jooble", "Opcionempleo", "Trabajos.com", "Manfred", "Welcome to the Jungle", "LABORA", "Empleo público", "Google"]));
    expect(Object.values(links).every((url) => url.startsWith("https://"))).toBe(true);
  });

  it("ask for remote work the way each one says it, in all of Spain", () => {
    const links = byName({ ...java, remoteOnly: true, postedWithin: "any" });
    expect(links.LinkedIn).toBe("https://www.linkedin.com/jobs/search/?keywords=java&location=Espa%C3%B1a&f_WT=2");
    expect(links.Indeed).toBe("https://es.indeed.com/jobs?q=java+teletrabajo");
  });

  it("give the international ones outside Spain, and nothing without words", () => {
    expect(Object.keys(byName({ ...java, country: "us" }))).toEqual(["LinkedIn", "Indeed", "Glassdoor", "Welcome to the Jungle", "Google"]);
    expect(openSearchLinks({ ...java, keywords: " " })).toEqual([]);
  });
});

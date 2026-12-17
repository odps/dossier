import { beforeEach, describe, expect, it, vi } from "vitest";

import { automaticAccess, forbiddenHost, neverOpened } from "./automatic-access";

const robotsAllowed = vi.hoisted(() => vi.fn(async () => true));
vi.mock("@/lib/startups/robots", () => ({ robotsAllowed }));

beforeEach(() => robotsAllowed.mockReset().mockResolvedValue(true));

describe("sites Dossier never opens (Xperia fork)", () => {
  it("knows each of them, on any of their hosts and countries", () => {
    for (const url of [
      "https://www.linkedin.com/jobs/view/1",
      "https://es.linkedin.com/jobs/view/1",
      "https://LinkedIn.com./jobs",
      "https://lnkd.in/abc",
      "https://es.indeed.com/viewjob?jk=2",
      "https://www.indeed.co.uk/viewjob",
      "https://www.infojobs.net/valencia/x/of-i1",
      "https://www.glassdoor.es/job",
      "https://www.glassdoor.com.mx/job",
      "https://www.tecnoempleo.com/x",
      "https://www.infoempleo.com/x",
      "https://es.talent.com/view?id=1",
      "https://www.welcometothejungle.com/es/companies/x",
      "https://wellfound.com/jobs/1",
      "linkedin.com/jobs/view/1",
      "http://user@www.linkedin.com:443/x",
      "https://www.linkedin.cn/jobs/view/1",
    ]) {
      expect(forbiddenHost(url), url).toBe(true);
    }
  });

  it("isn't fooled by a name inside another, nor by an address that isn't one", () => {
    for (const url of ["https://notlinkedin.com/x", "https://linkedin.com.example.org/x", "https://careers.acme.com/?from=linkedin.com", "https://indeedflex.com/x", "https://talent.company.com/x", "https://jobs.lever.co/linkedin/1", "", "not a link"]) {
      expect(forbiddenHost(url), url).toBe(false);
    }
  });

  it("leaves FreeHire's links to the employer to the user, and its API open", () => {
    expect(neverOpened("https://freehire.me/api/v1/go/designer-acme-1a2b?src=web")).toContain("only a person may follow");
    expect(neverOpened("https://FreeHire.me//API/v1/go/designer-acme-1a2b")).toContain("only a person may follow");
    expect(neverOpened("https://freehire.me/api/v1/jobs/designer-acme-1a2b")).toBeNull();
  });

  it("opens the rest only where robots.txt allows it, without asking it about a forbidden site", async () => {
    expect(await automaticAccess("https://careers.acme.example/1")).toBeNull();
    robotsAllowed.mockResolvedValue(false);
    expect(await automaticAccess("https://careers.acme.example/1")).toContain("robots.txt");
    robotsAllowed.mockClear();
    expect(await automaticAccess("https://www.linkedin.com/jobs/view/1")).toContain("paste");
    expect(await automaticAccess("not a link")).toContain("web address");
    expect(robotsAllowed).not.toHaveBeenCalled();
  });
});

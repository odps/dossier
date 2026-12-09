import { describe, expect, it } from "vitest";

import { boardsIn, companyBoardsSearchUrl, companySiteLink, fromAggregator, isAtsLink } from "./company-sites";

const posting = (extra: Partial<{ source: string; via: string; url: string; company: string }> = {}) => ({
  source: "JSEARCH",
  via: "LinkedIn",
  url: "https://www.linkedin.com/jobs/view/123",
  company: "Huerta Digital, S.L.",
  ...extra,
});

describe("companies' own sites (audit §3, trick 4)", () => {
  it("knows an applicant system's link and a posting from an aggregator", () => {
    expect(isAtsLink("https://job-boards.greenhouse.io/acme/jobs/1")).toBe(true);
    expect(isAtsLink("https://acme.wd3.myworkdayjobs.com/careers/job/1")).toBe(true);
    expect(isAtsLink("https://www.linkedin.com/jobs/view/1")).toBe(false);
    expect(isAtsLink("not a link")).toBe(false);
    expect(fromAggregator(posting())).toBe(true);
    expect(fromAggregator({ source: "GREENHOUSE", via: "", url: "https://job-boards.greenhouse.io/acme/jobs/1" })).toBe(false);
    expect(fromAggregator({ source: "SOME_FEED", via: "", url: "https://www.indeed.com/viewjob?jk=1" })).toBe(true);
  });

  it("prefers an applicant system's link, then the employer's own, then a board the user listed", () => {
    expect(companySiteLink(posting(), ["https://www.adzuna.es/details/1", "https://jobs.lever.co/huerta/1"], [])).toEqual({ url: "https://jobs.lever.co/huerta/1", why: "ats" });
    expect(companySiteLink(posting({ url: "https://careers.huerta.example/jobs/1" }), [], [])).toEqual({ url: "https://careers.huerta.example/jobs/1", why: "employer" });
    const boards = [...boardsIn("GREENHOUSE", "https://boards.greenhouse.io/huerta-digital\nnot a board!"), ...boardsIn("ASHBY", "albufera")];
    expect(boards).toEqual([{ portal: "GREENHOUSE", board: "huerta-digital" }, { portal: "ASHBY", board: "albufera" }]);
    expect(companySiteLink(posting(), [], boards)).toEqual({ url: "https://job-boards.greenhouse.io/huerta-digital", why: "board" });
    expect(companySiteLink(posting({ source: "INFOJOBS", via: "", url: "https://www.infojobs.net/x/of-1", company: "Albufera SA" }), [], boards)).toEqual({ url: "https://jobs.ashbyhq.com/albufera", why: "board" });
    // Nothing known: no link; and a posting from the company's board needs none.
    expect(companySiteLink(posting({ company: "Otra Empresa" }), [], boards)).toBeNull();
    expect(companySiteLink({ source: "LEVER", via: "", url: "https://jobs.lever.co/huerta/1", company: "Huerta" }, [], boards)).toBeNull();
  });
});

describe("the Google search for companies' boards (audit §3, trick 5)", () => {
  it("looks for the title on Greenhouse, Lever and Ashby, in the city or remote", () => {
    const url = new URL(companyBoardsSearchUrl({ title: "Product Designer", city: "Valencia", countryName: "Spain" })!);
    expect(url.origin + url.pathname).toBe("https://www.google.com/search");
    expect(url.searchParams.get("q")).toBe(
      'site:boards.greenhouse.io OR site:job-boards.greenhouse.io OR site:jobs.lever.co OR site:jobs.ashbyhq.com ("Valencia" OR "Remote - Spain" OR "Remote EU") "Product Designer"',
    );
    expect(new URL(companyBoardsSearchUrl({ title: 'UX "lead"', city: "", countryName: "" })!).searchParams.get("q")).toMatch(/\("Remote EU"\) "UX lead"$/);
    expect(companyBoardsSearchUrl({ title: "  ", city: "Valencia", countryName: "Spain" })).toBeNull();
  });
});

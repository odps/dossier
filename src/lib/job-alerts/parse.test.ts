import { describe, expect, it } from "vitest";

import { applicationSent, glassdoorAlert, indeedAlert, infojobsAlert, linkedinAlert, linkedinAlertText, tecnoempleoAlert } from "@/test/job-alert-fixtures";

import { classifyLink, NOT_AN_ALERT, parseAlert, unwrap } from "./parse";

// Job alert emails (Xperia fork): the jobs each one lists, with their links
// cleaned of tracking and sign-in tokens.

describe("job alert emails", () => {
  it("read LinkedIn's cards: the title on its link, then the company and the place", () => {
    expect(parseAlert({ html: linkedinAlert.html })).toEqual([
      {
        portal: "linkedin",
        via: "LinkedIn",
        id: "linkedin:4012345678",
        title: "Desarrollador Frontend",
        company: "Huerta Digital",
        place: "Valencia, Comunidad Valenciana, España (Híbrido)",
        url: "https://www.linkedin.com/jobs/view/4012345678/",
        details: "30.000 €-38.000 € / año\nContratación activa",
      },
      expect.objectContaining({ id: "linkedin:4012345679", title: "Senior Backend Developer & Platform", company: "Albufera", place: "España (En remoto)" }),
    ]);
  });

  it("never keep LinkedIn's one-time sign-in tokens", () => {
    const urls = parseAlert({ html: linkedinAlert.html }).map((job) => job.url);
    expect(urls.join(" ")).not.toMatch(/otpToken|midToken|midSig|trackingId/);
  });

  it("read an alert's plain text when it has no HTML, without its heading", () => {
    expect(parseAlert({ text: linkedinAlertText })).toEqual([
      expect.objectContaining({ id: "linkedin:4012345678", title: "Desarrollador Frontend", company: "Huerta Digital", place: "Valencia, Comunidad Valenciana, España" }),
      expect.objectContaining({ id: "linkedin:4012345679", title: "Senior Backend Developer", company: "Albufera", place: "España" }),
    ]);
  });

  it("read Indeed's jobs, and a sponsored one by its title, but none of its menus", () => {
    const jobs = parseAlert({ html: indeedAlert.html });
    expect(jobs).toEqual([
      expect.objectContaining({ id: "indeed:0123456789abcdef", title: "Desarrollador Java", company: "Naranjo Software", place: "Paterna, Valencia provincia", url: "https://es.indeed.com/viewjob?jk=0123456789abcdef" }),
      expect.objectContaining({ title: "Programador/a Java Junior", company: "Huerta Digital", place: "Valencia, Valencia provincia", url: "https://es.indeed.com/pagead/clk/dl?mo=r&ad=-6NYlbfkN0BaJ-ad" }),
    ]);
    // A sponsored job has no id of its own: one made from the job, the same each time.
    expect(jobs[1].id).toMatch(/^indeed:h[0-9a-f]{24}$/);
    expect(parseAlert({ html: indeedAlert.html })[1].id).toBe(jobs[1].id);
    expect(jobs[0].details).toBe("Desde 32.000 € al año");
  });

  it("read InfoJobs' jobs, from the link's own words when the email has only a button", () => {
    expect(parseAlert({ html: infojobsAlert.html })).toEqual([
      expect.objectContaining({ id: "infojobs:0a1b2c3d4e5f60718293a4b5c6d7e8", title: "Programador PHP Laravel", company: "Albufera Tech", url: "https://www.infojobs.net/valencia/programador-php-laravel/of-i0a1b2c3d4e5f60718293a4b5c6d7e8" }),
      expect.objectContaining({ title: "Analista programador net", company: "", place: "Paterna", url: "https://www.infojobs.net/paterna/analista-programador-net/of-ifedcba9876543210fedcba98765432" }),
    ]);
  });

  it("read Tecnoempleo's jobs, through a Google redirect too", () => {
    expect(parseAlert({ html: tecnoempleoAlert.html })).toEqual([
      expect.objectContaining({ id: "tecnoempleo:a1b2c3d4e5f6a7b8c9d0", title: "Desarrollador Java Spring", company: "Naranjo Software", place: "Valencia (Híbrido)" }),
      expect.objectContaining({ id: "tecnoempleo:0f1e2d3c4b5a69788796", title: "Ingeniero DevOps", company: "Albufera", place: "100% remoto", url: "https://www.tecnoempleo.com/ingeniero-devops-albufera/kubernetes-aws/rf-0f1e2d3c4b5a69788796" }),
    ]);
  });

  it("read Glassdoor's cards, the company first", () => {
    expect(parseAlert({ html: glassdoorAlert.html })).toEqual([
      expect.objectContaining({ id: "glassdoor:1009000000001", title: "Diseñador/a de producto", company: "Albufera", place: "Valencia", url: "https://www.glassdoor.es/job-listing/j?jl=1009000000001" }),
    ]);
  });

  it("tell an alert from other mail of the same portals", () => {
    expect(NOT_AN_ALERT.test(applicationSent.subject)).toBe(true);
    for (const alert of [linkedinAlert, indeedAlert, infojobsAlert, tecnoempleoAlert, glassdoorAlert]) expect(NOT_AN_ALERT.test(alert.subject), alert.subject).toBe(false);
  });

  it("know the portals' links, and nothing else", () => {
    expect(classifyLink("https://www.linkedin.com/jobs/view/senior-developer-at-acme-4012345678?x=1")).toMatchObject({ id: "4012345678", url: "https://www.linkedin.com/jobs/view/4012345678/" });
    expect(classifyLink("https://es.jooble.org/desc/-7712345678?ckey=x")).toMatchObject({ id: "-7712345678", url: "https://es.jooble.org/desc/-7712345678" });
    expect(classifyLink("https://es.talent.com/view?id=123456789012345678&utm=1")).toMatchObject({ url: "https://es.talent.com/view?id=123456789012345678" });
    expect(classifyLink("https://www.infoempleo.com/ofertasdetrabajo/tecnico-de-sistemas/valencia/2900001/")).toMatchObject({ id: "2900001" });
    expect(classifyLink("https://www.getmanfred.com/ofertas-empleo/1234/backend-developer")).toMatchObject({ id: "1234" });
    expect(classifyLink("https://ticjob.es/esp/trabajo/desarrollador-java/70002")).toMatchObject({ id: "70002" });
    expect(classifyLink("https://www.linkedin.com/feed/")).toBeNull();
    expect(classifyLink("javascript:alert(1)")).toBeNull();
    // A tracking link that would sign someone in is never kept.
    expect(classifyLink("https://es.indeed.com/pagead/clk?ad=1&authToken=x")).toBeNull();
  });

  it("take off the wrappers mail apps put around links", () => {
    expect(unwrap("https://www.google.com/url?q=https%3A%2F%2Fwww.infojobs.net%2Fx&sa=D")).toBe("https://www.infojobs.net/x");
    expect(unwrap("https://eur01.safelinks.protection.outlook.com/?url=https%3A%2F%2Fes.indeed.com%2Fviewjob%3Fjk%3Dabc&data=1")).toBe("https://es.indeed.com/viewjob?jk=abc");
  });
});

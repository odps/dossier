import { describe, expect, it } from "vitest";

import { applicationScore, matchApplication, type ApplicationCandidate } from "./application-match";

// (Xperia fork) Which application a page is for, beyond what forms.test.tsx covers.

const acme: ApplicationCandidate = { id: "acme", company: "Acme", role: "Data Engineer", postingUrl: "https://freehire.example/go/abc" };
const page = (url: string, title = "") => ({ url, title });

describe("applicationScore", () => {
  it("knows the form's own address when the posting's is an aggregator's", () => {
    const form = page("https://job-boards.greenhouse.io/acme/jobs/123456");
    expect(applicationScore(form, { ...acme, company: "" })).toBe(0);
    expect(applicationScore(form, { ...acme, company: "", formUrl: "https://job-boards.greenhouse.io/acme/jobs/123456" })).toBe(100);
    expect(applicationScore(page("https://careers.acme.example/open?gh_jid=123456"), { ...acme, formUrl: "https://job-boards.greenhouse.io/acme/jobs/123456" })).toBe(80);
  });

  it("isn't sure when one page shows every job and its id says it's another", () => {
    const one = { ...acme, company: "", postingUrl: "https://careers.acme.example/jobs/open?job=100001" };
    expect(applicationScore(page("https://careers.acme.example/jobs/open?job=100001"), one)).toBe(100);
    expect(applicationScore(page("https://careers.acme.example/jobs/open?job=100002"), one)).toBe(50);
  });
});

describe("matchApplication", () => {
  it("prefers the one validated last among equals, and the surer one over it", () => {
    const form = page("https://jobs.acme.example/x/123456");
    const older = { ...acme, id: "older", postingUrl: "https://jobs.acme.example/y/123456", approvedAt: new Date("2026-12-17T10:00:00Z") };
    const newer = { ...acme, id: "newer", postingUrl: "https://jobs.acme.example/z/123456", approvedAt: new Date("2026-12-17T11:00:00Z") };
    const none = { ...acme, id: "none", postingUrl: "https://jobs.acme.example/w/123456" };
    expect(matchApplication(form, [none, older, newer])).toBe("newer");
    expect(matchApplication(form, [none, { ...none, id: "second" }])).toBe("none");
    expect(matchApplication(form, [newer, { ...none, id: "exact", postingUrl: form.url }])).toBe("exact");
  });
});

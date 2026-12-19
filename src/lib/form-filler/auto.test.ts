import { describe, expect, it } from "vitest";

import { APPROVAL_MS, autoFillDecision, isApplicationsPage, readyToAutoFill } from "./auto";
import { planFill } from "./match";
import type { FieldKind, ScannedField } from "./types";
import { ANSWERS } from "./forms.test-data";

// (Xperia fork) When a form may fill by itself: the one thing that sends the
// user's data to a site without another click.

const now = new Date("2026-12-18T10:00:00Z");
const GREENHOUSE = "https://job-boards.greenhouse.io";
const base: Parameters<typeof autoFillDecision>[0] = {
  enabled: true,
  linked: true,
  origin: GREENHOUSE,
  page: { url: `${GREENHOUSE}/acme/jobs/123456` },
  postingUrl: `${GREENHOUSE}/acme/jobs/123456`,
  formUrl: "",
  atsRef: "GREENHOUSE:acme:123456",
  score: 100,
  approvedAt: new Date(now.getTime() - 60_000),
  filledAt: null,
  sent: false,
  now,
};
const decide = (changes: Partial<typeof base> = {}) => autoFillDecision({ ...base, ...changes });

describe("autoFillDecision", () => {
  it("fills the form that was validated, on its own site", () => {
    expect(decide()).toBe("auto");
    expect(decide({ page: { url: `${GREENHOUSE}/acme/jobs/123456?gh_src=abc#app` } })).toBe("auto");
    // Known by its address alone, or by the company's own site.
    expect(decide({ atsRef: "" })).toBe("auto");
    expect(decide({ origin: "https://www.acme.example", page: { url: "https://www.acme.example/careers/data-engineer/apply" }, postingUrl: "https://acme.example/careers/data-engineer", atsRef: "" })).toBe("auto");
  });

  it("never believes the page about where it is: the browser's origin decides", () => {
    expect(decide({ origin: "https://evil.example" })).toBe("ask");
    expect(decide({ origin: "https://job-boards.greenhouse.io.evil.example" })).toBe("ask");
    // Saying the truth about a wrong site is no better.
    expect(decide({ origin: "https://evil.example", page: { url: "https://evil.example/acme/jobs/123456" } })).toBe("ask");
    expect(decide({ page: { url: "not an address" } })).toBe("ask");
    expect(decide({ origin: "null" })).toBe("ask");
    expect(decide({ origin: `${GREENHOUSE}/` })).toBe("ask");
  });

  it("isn't fooled by the job's id on another host, or by another company on the same one", () => {
    expect(decide({ origin: "https://evil.example", page: { url: "https://evil.example/jobs?gh_jid=123456" }, score: 80 })).toBe("ask");
    expect(decide({ page: { url: `${GREENHOUSE}/evil/jobs/999999?x=123456` }, score: 80 })).toBe("ask");
    expect(decide({ page: { url: `${GREENHOUSE}/evil/jobs/123456` }, score: 80 })).toBe("ask");
    // A shared site whose addresses aren't known: only the very same page.
    const shared = { origin: "https://jobs.smartrecruiters.com", postingUrl: "https://jobs.smartrecruiters.com/Acme/7439990001", atsRef: "" };
    expect(decide({ ...shared, page: { url: "https://jobs.smartrecruiters.com/Acme/7439990001" }, score: 100 })).toBe("auto");
    expect(decide({ ...shared, page: { url: "https://jobs.smartrecruiters.com/Evil/1?x=7439990001" }, score: 80 })).toBe("ask");
    // One page for every company, told apart in its query: the same job's number under another company is another form.
    const sap = { origin: "https://career5.successfactors.eu", postingUrl: "https://career5.successfactors.eu/career?company=acme&career_job_req_id=12345", atsRef: "" };
    expect(decide({ ...sap, page: { url: "https://career5.successfactors.eu/career?company=evil&career_job_req_id=12345" }, score: 100 })).toBe("ask");
    expect(decide({ ...sap, page: { url: "https://career5.successfactors.eu/career?career_job_req_id=12345" }, score: 100 })).toBe("ask");
    expect(decide({ ...sap, page: { url: "https://career5.successfactors.eu/career?company=acme&career_job_req_id=12345&lang=en_US" }, score: 100 })).toBe("auto");
    // Anyone can make a form there: another one that names the validated one's id is still another form.
    const forms = { origin: "https://forms.office.com", postingUrl: "", formUrl: "https://forms.office.com/r/Acme12345", atsRef: "" };
    expect(decide({ ...forms, page: { url: "https://forms.office.com/r/Acme12345" }, score: 100 })).toBe("auto");
    expect(decide({ ...forms, page: { url: "https://forms.office.com/r/Evil98765?x=Acme12345" }, score: 80 })).toBe("ask");
    // Every company's jobs on one host, as Comeet and Jobylon have them: another company's form with the id in its query is another form.
    const comeet = { origin: "https://www.comeet.com", postingUrl: "https://www.comeet.com/jobs/acme/A1.B2C/data-engineer/C3.D4E", atsRef: "" };
    expect(decide({ ...comeet, page: { url: "https://www.comeet.com/jobs/acme/A1.B2C/data-engineer/C3.D4E" }, score: 100 })).toBe("auto");
    expect(decide({ ...comeet, page: { url: "https://www.comeet.com/jobs/evil/E5.F6G/apply?ref=C3.D4E" }, score: 80 })).toBe("ask");
    const jobylon = { origin: "https://emp.jobylon.com", postingUrl: "https://emp.jobylon.com/jobs/123456-acme-data-engineer/", atsRef: "" };
    expect(decide({ ...jobylon, page: { url: "https://emp.jobylon.com/applications/jobs/999999/create/?job=123456" }, score: 80 })).toBe("ask");
  });

  it("tells whether a page is the application's form, for keeping its fields too (isApplicationsPage)", () => {
    const application = { postingUrl: base.postingUrl, formUrl: "", atsRef: base.atsRef };
    expect(isApplicationsPage(GREENHOUSE, `${GREENHOUSE}/acme/jobs/123456`, application)).toBe(true);
    expect(isApplicationsPage("https://evil.example", `${GREENHOUSE}/acme/jobs/123456`, application)).toBe(false);
    expect(isApplicationsPage("https://evil.example", "https://evil.example/jobs?gh_jid=123456", application)).toBe(false);
    expect(isApplicationsPage(GREENHOUSE, `${GREENHOUSE}/evil/jobs/999999`, application)).toBe(false);
  });

  it("only over https, and never on a site that forbids it", () => {
    expect(decide({ origin: "http://acme.example", page: { url: "http://acme.example/apply" }, postingUrl: "http://acme.example/apply", atsRef: "" })).toBe("ask");
    expect(decide({ origin: "https://www.linkedin.com", page: { url: "https://www.linkedin.com/jobs/view/123456" }, postingUrl: "https://www.linkedin.com/jobs/view/123456", atsRef: "" })).toBe("ask");
  });

  it("once, within a day, for one not sent, with the setting on and this install's bookmarklet", () => {
    expect(decide({ enabled: false })).toBe("ask");
    expect(decide({ linked: false })).toBe("ask");
    expect(decide({ sent: true })).toBe("ask");
    expect(decide({ filledAt: now })).toBe("ask");
    expect(decide({ approvedAt: null })).toBe("ask");
    expect(decide({ approvedAt: new Date(now.getTime() - APPROVAL_MS - 1) })).toBe("ask");
    expect(decide({ approvedAt: new Date(now.getTime() + 1) })).toBe("ask");
    expect(decide({ score: 70 })).toBe("ask");
  });
});

const field = (id: string, label: string, kind: FieldKind, overrides: Partial<ScannedField> = {}): ScannedField => ({ id, kind, label, name: "", htmlId: "", placeholder: "", autocomplete: "", description: "", section: "", options: [], required: true, multiple: false, hasValue: false, maxLength: null, accept: "", ...overrides });

describe("readyToAutoFill", () => {
  const ready = (fields: ScannedField[], unmatched = 0, edits = {}) => readyToAutoFill(fields, planFill(fields, ANSWERS, "en"), edits, unmatched);
  it("needs every required answer, beside what's always the user's", () => {
    const name = field("f0", "First name", "text");
    expect(ready([name, field("f1", "I agree to the privacy policy", "checkbox"), field("f2", "Gender", "select", { options: ["A", "B"] })])).toBe(true);
    expect(ready([name], 1)).toBe(false);
    const why = field("f1", "Why do you want this job, in a few words?", "textarea");
    expect(ready([name, why])).toBe(false);
    expect(ready([name, { ...why, required: false }])).toBe(true);
    expect(ready([name, why], 0, { f1: { value: "The product.", by: "user" } })).toBe(true);
    expect(ready([name, { ...why, hasValue: true }])).toBe(true);
  });
});

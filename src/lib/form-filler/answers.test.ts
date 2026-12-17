import { describe, expect, it } from "vitest";

import { applicationScore, matchApplication } from "./application-match";
import { buildAnswers, splitName, splitPhone, type AnswerSources } from "./answers";
import { EMPTY_PREFERENCES } from "@/lib/job-preferences";

import { asText, preferenceExtras, profileExtrasFrom } from "./profile-extras";
import { NO_SAVED_ANSWERS } from "./saved";

// (Xperia fork) What the form filler answers with, and which application a page is for.

const NO_EXTRAS = profileExtrasFrom();

const sources = (overrides: Partial<AnswerSources> = {}): AnswerSources => ({
  profile: {
    basics: {
      name: "Ada Example",
      headline: "Backend engineer",
      email: "ada@example.com",
      phone: "+34 600 000 000",
      dob: "1990-03-15",
      website: "https://github.com/ada-example",
      address: "",
      city: "Valencia",
      country: "Spain",
      linkedin: "https://www.linkedin.com/in/ada-example",
      summary: "Builds payment systems.",
      showAge: false,
    },
    experience: [
      { id: "e1", role: "Backend Engineer", company: "Example Labs", location: "", descriptor: "", volunteering: false, bullets: "", skillIds: [], startYear: 2018, startMonth: 1, endYear: null, endMonth: null, current: true },
      { id: "e2", role: "Mentor", company: "Code Club", location: "", descriptor: "", volunteering: true, bullets: "", skillIds: [], startYear: 2020, startMonth: 1, endYear: null, endMonth: null, current: true },
    ],
    customSections: [],
    education: [{ id: "d1", degree: "BSc Computer Science", school: "Example University", notes: "", startYear: 2008, startMonth: null, endYear: 2012, endMonth: null, current: false }],
    languages: [
      { id: "l1", name: "Spanish", level: "NATIVE" },
      { id: "l2", name: "English", level: "C1" },
    ],
    skills: [
      { id: "s1", name: "Python", group: "", level: null, years: 3 },
      { id: "s2", name: "Docker", group: "", level: "ADVANCED", years: null },
    ],
  },
  extras: NO_EXTRAS,
  saved: NO_SAVED_ANSWERS,
  relocate: null,
  application: null,
  today: new Date("2026-01-01T00:00:00Z"),
  ...overrides,
});

describe("names and phones", () => {
  it("splits a name it can be sure of, and marks the rest as guesses", () => {
    expect(splitName("Ada Example")).toEqual({ first: "Ada", last: "Example", sure: true });
    expect(splitName("Ana María García López")).toEqual({ first: "Ana María", last: "García López", sure: false });
    expect(splitName("Juan García López")).toEqual({ first: "Juan", last: "García López", sure: false });
    expect(splitName("Cher")).toEqual({ first: "Cher", last: "", sure: false });
  });

  it("splits a phone number's country code by the calling code plan", () => {
    expect(splitPhone("+34 600 000 000")).toEqual({ code: "+34", national: "600000000" });
    expect(splitPhone("+1 (555) 010-0000")).toEqual({ code: "+1", national: "5550100000" });
    expect(splitPhone("00351 912 345 678")).toEqual({ code: "+351", national: "912345678" });
    expect(splitPhone("600 000 000")).toEqual({ code: "", national: "600 000 000" });
  });
});

describe("the answers", () => {
  it("takes what the profile says, and only that", () => {
    const answers = buildAnswers(sources());
    expect(answers.text).toMatchObject({
      firstName: "Ada",
      lastName: "Example",
      phoneCountryCode: "+34",
      location: "Valencia, Spain",
      // The website is on GitHub: it's the GitHub link, not a portfolio.
      github: "https://github.com/ada-example",
      portfolio: "",
      // Volunteering isn't a current employer.
      currentCompany: "Example Labs",
      currentTitle: "Backend Engineer",
      yearsExperience: "8",
      education: "BSc Computer Science",
      languages: "Spanish (Native), English (Advanced (C1))",
      salary: "",
      howDidYouHear: "",
      coverLetterText: "",
    });
    expect(answers.yesNo).toEqual({});
    expect(answers.eeo).toEqual({});
    expect(answers.files).toEqual({ resume: false, coverLetter: false });
    expect(answers.review).toContain("dob");
  });

  it("adds the extra profile fields, the saved answers and the application", () => {
    const answers = buildAnswers(
      sources({
        extras: { ...NO_EXTRAS, portfolioUrl: "https://ada.example.com", salaryExpectationMin: "40000", salaryExpectationTarget: "45000", salaryCurrency: "EUR", noticePeriod: "30 days", availableFrom: "2027-01-15", workPermit: "EU citizen", drivingLicence: "B", targetRoles: "Platform Engineer" },
        saved: { ...NO_SAVED_ANSWERS, howDidYouHear: "LinkedIn", sponsorship: "no", workAuthorization: "yes", gender: "Prefer not to say" },
        relocate: false,
        application: { role: "Staff Engineer", coverLetterText: " Dear team ", hasResume: true, hasLetter: false },
      }),
    );
    expect(answers.text).toMatchObject({ portfolio: "https://ada.example.com", salary: "45000 EUR", noticePeriod: "30 days", startDate: "2027-01-15", drivingLicence: "B", desiredRole: "Staff Engineer", howDidYouHear: "LinkedIn", coverLetterText: "Dear team" });
    expect(answers.yesNo).toEqual({ workAuthorization: true, sponsorship: false, relocate: false, drivingLicence: true });
    expect(answers.eeo).toEqual({ gender: "Prefer not to say" });
    expect(answers.files).toEqual({ resume: true, coverLetter: false });
    expect(answers.notes.workAuthorization).toContain("EU citizen");
  });

  it("gives years with a skill only where the profile says them", () => {
    expect(buildAnswers(sources()).skillYears).toEqual([{ name: "Python", years: 3 }]);
  });

  it("tells the work that counts for this profile's jobs from all of it", () => {
    const support = { id: "e0", role: "Phone Support Agent", company: "Example Telecom", location: "", descriptor: "", volunteering: false, bullets: "", skillIds: [], startYear: 2012, startMonth: 1, endYear: 2016, endMonth: 12, current: false };
    const { profile } = sources();
    const both = { ...profile, experience: [...profile.experience, support] };

    // Nothing says which roles count.
    expect(buildAnswers(sources({ profile: both }))).toMatchObject({ text: { yearsExperience: "13" }, relevantYears: null, notes: {} });
    // The user said which.
    const chosen = buildAnswers(sources({ profile: both, relevantRoles: ["e1"] }));
    expect(chosen.relevantYears).toBe(8);
    expect(chosen.notes.yearsExperience).toBe("In the work this profile looks for: 8 years.");
    // Told by the titles of the jobs it looks for.
    const guessed = buildAnswers(sources({ profile: { ...both, preferences: { ...EMPTY_PREFERENCES, targetRoles: ["Backend Engineer"] } } }));
    expect(guessed.relevantYears).toBe(8);
    expect(guessed.notes.yearsExperience).toContain("going by your job titles");
    expect(buildAnswers(sources({ profile: both, relevantRoles: [] }))).toMatchObject({ relevantYears: 0, notes: { yearsExperience: "In the work this profile looks for: 0 months." } });
  });

  it("reads a licence field that says there's none as no", () => {
    const answers = buildAnswers(sources({ extras: { ...NO_EXTRAS, drivingLicence: "No" } }));
    expect(answers.yesNo.drivingLicence).toBe(false);
    expect(answers.text.drivingLicence).toBe("");
  });
});

describe("the extra profile fields", () => {
  it("come from the profile's job preferences first", () => {
    expect(preferenceExtras(undefined)).toEqual({});
    const preferences = {
      ...EMPTY_PREFERENCES,
      salaryExpectationMin: 40000,
      salaryCurrency: "EUR",
      availableFrom: "2027-02-01",
      workPermit: { eu: true, countries: ["Switzerland"], needsSponsorship: true },
      drivingLicence: { held: true, type: "B" },
      targetRoles: ["Platform Engineer"],
    };
    expect(profileExtrasFrom(preferenceExtras(preferences), { githubUrl: "https://github.com/ada" })).toMatchObject({
      githubUrl: "https://github.com/ada",
      salaryExpectationMin: "40000",
      salaryExpectationTarget: "",
      salaryCurrency: "EUR",
      availableFrom: "2027-02-01",
      workPermit: "Can work in the EU/EEA; Can work in Switzerland; needs visa sponsorship elsewhere",
      drivingLicence: "B",
      targetRoles: "Platform Engineer",
    });
    expect(preferenceExtras({ ...EMPTY_PREFERENCES, drivingLicence: { held: false, type: "" } })).toMatchObject({ drivingLicence: "No", workPermit: "" });
  });

  it("reads them from a Profile row, ProfileField rows or the basics, the first that has each", () => {
    const row = { id: "p1", githubUrl: "https://github.com/ada", availableFrom: new Date("2027-01-15T00:00:00Z"), salaryExpectationTarget: 45000, targetRoles: ["Platform Engineer", "SRE"], drivingLicence: null };
    const fields = [{ key: "noticePeriod", value: "1 month" }, { key: "githubUrl", value: "https://github.com/other" }];
    expect(profileExtrasFrom(row, fields, { portfolioUrl: " https://ada.example.com " })).toEqual({
      githubUrl: "https://github.com/ada",
      portfolioUrl: "https://ada.example.com",
      salaryExpectationMin: "",
      salaryExpectationTarget: "45000",
      salaryCurrency: "",
      noticePeriod: "1 month",
      availableFrom: "2027-01-15",
      workPermit: "",
      drivingLicence: "",
      targetRoles: "Platform Engineer, SRE",
    });
  });

  it("is empty before the fields exist", () => {
    expect(Object.values(profileExtrasFrom({ id: "p1", name: "Backend" }, [], null, undefined)).every((value) => value === "")).toBe(true);
  });

  it("writes any stored value as text", () => {
    expect(asText(true)).toBe("Yes");
    expect(asText(new Date("invalid"))).toBe("");
    expect(asText({ toString: () => "45000.50" })).toBe("45000.50");
    expect(asText({})).toBe("");
  });
});

describe("which application a page is for", () => {
  const applications = [
    { id: "lever", company: "Acme Robotics", role: "Backend Engineer", postingUrl: "https://jobs.lever.co/acme/0a1b2c3d-1111-2222-3333-444455556666" },
    { id: "greenhouse", company: "Initech", role: "Platform Engineer", postingUrl: "https://initech.example/careers/job?gh_jid=4012345" },
    { id: "named", company: "Globex", role: "Site Reliability Engineer", postingUrl: "" },
    { id: "other", company: "Hooli", role: "Data Engineer", postingUrl: "https://boards.greenhouse.io/hooli/jobs/777777" },
  ];

  it("knows the posting's own page, with /apply after it", () => {
    expect(matchApplication({ url: "https://jobs.lever.co/acme/0a1b2c3d-1111-2222-3333-444455556666/apply", title: "" }, applications)).toBe("lever");
  });

  it("knows the same job's id on another site, as Greenhouse's embed has it", () => {
    expect(matchApplication({ url: "https://boards.greenhouse.io/embed/job_app?for=initech&token=4012345", title: "Job Application" }, applications)).toBe("greenhouse");
  });

  it("falls back on the company's name in the address or the title", () => {
    expect(matchApplication({ url: "https://apply.workable.com/globex/j/ABC123DEF4/apply/", title: "Site Reliability Engineer - Globex" }, applications)).toBe("named");
    expect(applicationScore({ url: "https://apply.workable.com/globex/j/ABC123DEF4/apply/", title: "Site Reliability Engineer - Globex" }, applications[2])).toBe(60);
    expect(applicationScore({ url: "https://careers.example/jobs", title: "Jobs at Globex" }, applications[2])).toBe(40);
  });

  it("chooses none rather than a guess", () => {
    expect(matchApplication({ url: "https://boards.greenhouse.io/umbrella/jobs/123456", title: "Umbrella" }, applications)).toBeNull();
    expect(matchApplication({ url: "not a url", title: "" }, applications)).toBeNull();
  });
});

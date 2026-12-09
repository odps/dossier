import { describe, expect, it } from "vitest";

import { drivingLicenceLine, EMPTY_PREFERENCES, formatSalary, preferencesForPrompt, preferencesFromRow, workPermitLine } from "./job-preferences";

const row = {
  targetRoles: ["Product Manager"],
  salaryExpectationMin: 45000,
  salaryExpectationTarget: 52000,
  salaryCurrency: "EUR",
  githubUrl: "https://github.com/example",
  portfolioUrl: "",
  noticePeriod: "1 month",
  availableFrom: new Date("2027-01-15T00:00:00Z"),
  workPermit: { eu: true, countries: ["United Kingdom"], needsSponsorship: true },
  drivingLicence: { held: true, type: "B" },
};

describe("job preferences (Xperia fork)", () => {
  it("reads a profile row, with anything unreadable as empty", () => {
    expect(preferencesFromRow({ ...row, targetRoles: "nope", workPermit: null, drivingLicence: "x" })).toMatchObject({
      targetRoles: [],
      workPermit: EMPTY_PREFERENCES.workPermit,
      drivingLicence: EMPTY_PREFERENCES.drivingLicence,
      availableFrom: "2027-01-15",
    });
    expect(preferencesFromRow({ ...row, workPermit: {}, drivingLicence: {} })).toMatchObject({
      workPermit: { eu: false, countries: [], needsSponsorship: false },
      drivingLicence: { held: null, type: "" },
    });
  });

  it("writes salaries, permits and licences in words", () => {
    expect(formatSalary(45000, 52000, "EUR")).toBe("45,000–52,000 EUR");
    expect(formatSalary(45000, 45000, "")).toBe("45,000");
    expect(formatSalary(null, null, "EUR")).toBe("");
    expect(workPermitLine({ eu: true, countries: ["United Kingdom"], needsSponsorship: true })).toBe("EU/EEA, United Kingdom; needs sponsorship elsewhere");
    expect(workPermitLine(EMPTY_PREFERENCES.workPermit)).toBe("");
    expect(drivingLicenceLine({ held: true, type: "B" })).toBe("Yes (B)");
    expect(drivingLicenceLine({ held: false, type: "" })).toBe("No");
    expect(drivingLicenceLine({ held: null, type: "" })).toBe("");
  });

  it("gives the AI only what's filled in, and never the links", () => {
    const prompt = preferencesForPrompt(preferencesFromRow(row));
    expect(prompt).toEqual({
      targetRoles: ["Product Manager"],
      salaryExpectation: "at least 45,000 EUR, aiming for 52,000 EUR gross a year",
      noticePeriod: "1 month",
      availableFrom: "2027-01-15",
      workPermit: "EU/EEA, United Kingdom; needs sponsorship elsewhere",
      drivingLicence: "Yes (B)",
    });
    expect(JSON.stringify(prompt)).not.toContain("github");
    expect(preferencesForPrompt(EMPTY_PREFERENCES)).toBeNull();
    expect(preferencesForPrompt(undefined)).toBeNull();
  });
});

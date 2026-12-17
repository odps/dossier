import { experienceMonths, languageLevelLabel, relevantMonths, relevantRolesOf, type ProfileData } from "@/lib/profile";

import { EEO_KEYS, type AnswerKey, type Answers } from "./match";
import type { ProfileExtras } from "./profile-extras";
import type { SavedAnswers } from "./saved";

// (Xperia fork) Everything the form filler can answer with, from one
// profile, one application and the answers the user saved. Only what's
// written there: an answer Dossier would have to guess is left out, and a
// split it can't be sure of (a name in three words) is marked for review.

export type AnswerSources = {
  profile: Pick<ProfileData, "basics" | "experience" | "customSections" | "education" | "languages" | "skills" | "preferences">;
  extras: ProfileExtras;
  saved: SavedAnswers;
  /** The roles the user said count as experience for this profile's jobs (profile settings); without them they're told by their titles. */
  relevantRoles?: readonly string[] | null;
  /** Whether the profile would move, once the user has looked at where it wants to work; null before. */
  relocate: boolean | null;
  application: { role: string; coverLetterText: string; hasResume: boolean; hasLetter: boolean } | null;
  today: Date;
};

/** Country calling codes of two digits; 1 and 7 are one digit, every other is three (ITU E.164). */
const TWO_DIGIT_CODES = new Set([20, 27, 30, 31, 32, 33, 34, 36, 39, 40, 41, 43, 44, 45, 46, 47, 48, 49, 51, 52, 53, 54, 55, 56, 57, 58, 60, 61, 62, 63, 64, 65, 66, 81, 82, 84, 86, 90, 91, 92, 93, 94, 95, 98]);

/** "+34 612 34 56 78" → "+34" and "612345678"; a number without its country code stays as written. */
export function splitPhone(phone: string): { code: string; national: string } {
  const match = /^(?:\+|00)\s*(\d[\d\s().-]*)$/.exec(phone.trim());
  if (!match) return { code: "", national: phone.trim() };
  const digits = match[1].replace(/\D/g, "");
  const length = digits[0] === "1" || digits[0] === "7" ? 1 : TWO_DIGIT_CODES.has(Number(digits.slice(0, 2))) ? 2 : 3;
  return { code: `+${digits.slice(0, length)}`, national: digits.slice(length) };
}

/** A full name as first and last: sure only for two words; three or more are a guess the user checks. */
export function splitName(full: string): { first: string; last: string; sure: boolean } {
  const words = full.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return { first: "", last: "", sure: true };
  if (words.length === 1) return { first: words[0], last: "", sure: false };
  if (words.length === 2) return { first: words[0], last: words[1], sure: true };
  // "Ana María García López": two names and two surnames is the common Spanish shape.
  if (words.length === 4) return { first: words.slice(0, 2).join(" "), last: words.slice(2).join(" "), sure: false };
  return { first: words[0], last: words.slice(1).join(" "), sure: false };
}

const isUrlOf = (url: string, host: RegExp) => {
  try {
    return host.test(new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`).hostname);
  } catch {
    return false;
  }
};

/**
 * Months of the work this profile looks for, and whether the roles that
 * count are Dossier's guess. Null when none can be told.
 */
function relevantWork(profile: AnswerSources["profile"], chosen: readonly string[] | null, today: Date): { months: number | null; guessed: boolean } {
  // Both read only the work and the preferences, which the sources have.
  const whole = profile as ProfileData;
  const { ids, guessed } = relevantRolesOf(whole, chosen);
  return { months: relevantMonths(whole, ids, today), guessed };
}

/** "3 years", "17 months": short stretches in months, since a year less matters there. */
const stretch = (months: number) => (months < 24 ? `${months} month${months === 1 ? "" : "s"}` : `${Math.floor(months / 12)} years`);

/** "No", "None", "Ninguno": a licence field that says there's none. */
const NONE = /^(no|none|ninguno|ninguna|sin|n\/a|-)\b/i;

export function buildAnswers({ profile, extras, saved, relocate, relevantRoles, application, today }: AnswerSources): Answers {
  const { basics } = profile;
  const name = splitName(basics.name);
  const surnames = name.last.split(/\s+/).filter(Boolean);
  const phone = splitPhone(basics.phone);
  const current = profile.experience.find((entry) => entry.current && !entry.volunteering);
  const months = experienceMonths(profile, today);
  const relevant = relevantWork(profile, relevantRoles ?? null, today);
  const website = basics.website.trim();
  const github = extras.githubUrl || (website && isUrlOf(website, /(^|\.)github\.com$/i) ? website : "");
  const portfolio = extras.portfolioUrl || (website && !isUrlOf(website, /(^|\.)(github|linkedin)\.com$/i) ? website : "");
  const salaryAmount = extras.salaryExpectationTarget || extras.salaryExpectationMin;
  const salary = salaryAmount ? [salaryAmount, extras.salaryCurrency].filter(Boolean).join(" ") : "";
  const education = profile.education[0];
  const licence = extras.drivingLicence;

  const review: AnswerKey[] = ["dob"];
  if (!name.sure) review.push("firstName", "lastName", "firstSurname", "secondSurname");
  if (surnames.length !== 2) review.push("firstSurname", "secondSurname");

  const answers: Answers = {
    text: {
      fullName: basics.name.trim(),
      firstName: name.first,
      lastName: name.last,
      firstSurname: surnames.length === 2 ? surnames[0] : name.last,
      secondSurname: surnames.length === 2 ? surnames[1] : "",
      email: basics.email.trim(),
      phone: basics.phone.trim(),
      phoneCountryCode: phone.code,
      phoneNational: phone.national,
      city: basics.city.trim(),
      country: basics.country.trim(),
      location: [basics.city.trim(), basics.country.trim()].filter(Boolean).join(", "),
      address: basics.address.trim(),
      linkedin: basics.linkedin.trim(),
      github,
      portfolio,
      currentCompany: current?.company.trim() ?? "",
      currentTitle: current?.role.trim() ?? "",
      desiredRole: application?.role.trim() || extras.targetRoles,
      headline: basics.headline.trim(),
      summary: basics.summary.trim(),
      salary,
      noticePeriod: extras.noticePeriod,
      startDate: extras.availableFrom,
      drivingLicence: licence && !NONE.test(licence) ? licence : "",
      languages: profile.languages.map((language) => `${language.name} (${languageLevelLabel(language.level)})`).join(", "),
      yearsExperience: months > 0 ? String(Math.floor(months / 12)) : "",
      education: education?.degree.trim() ?? "",
      school: education?.school.trim() ?? "",
      howDidYouHear: saved.howDidYouHear,
      dob: basics.dob.trim(),
      coverLetterText: application?.coverLetterText.trim() ?? "",
    },
    yesNo: {
      ...(saved.workAuthorization ? { workAuthorization: saved.workAuthorization === "yes" } : {}),
      ...(saved.sponsorship ? { sponsorship: saved.sponsorship === "yes" } : {}),
      ...(relocate === null ? {} : { relocate }),
      ...(licence ? { drivingLicence: !NONE.test(licence) } : {}),
    },
    languages: profile.languages.map(({ name, level }) => ({ name, level })),
    eeo: Object.fromEntries(EEO_KEYS.filter((key) => saved[key]).map((key) => [key, saved[key]])),
    review,
    files: { resume: application?.hasResume ?? false, coverLetter: application?.hasLetter ?? false },
    notes: {
      ...(extras.workPermit ? { workAuthorization: `Your profile says: “${extras.workPermit}”.`, sponsorship: `Your profile says: “${extras.workPermit}”.` } : {}),
      ...(relevant.months === null ? {} : { yearsExperience: `In the work this profile looks for: ${stretch(relevant.months)}${relevant.guessed ? ", going by your job titles" : ""}.` }),
    },
    // Only where the user says it: no level or mention of a skill is turned into years.
    skillYears: profile.skills.flatMap(({ name, years }) => (years ? [{ name, years }] : [])),
    relevantYears: relevant.months === null ? null : Math.floor(relevant.months / 12),
  };
  return answers;
}

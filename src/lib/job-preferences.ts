import { z } from "zod";

// Xperia fork: what forms and recruiters ask that a resume doesn't say: the
// roles a profile is after, the salary it expects, the person's links to
// GitHub and a portfolio, notice period and availability, work permit and
// driving licence. Kept on Profile (prisma/schema.prisma). The target roles
// and the salary expectation are each profile's own; the rest is about the
// person, so saving it writes every profile (SHARED_PREFERENCES).

/** Where the person may work: the EU or EEA, other countries by name, and whether they need sponsorship elsewhere. Profile.workPermit */
export const workPermitSchema = z.object({
  eu: z.boolean().catch(false),
  countries: z.array(z.string().trim().min(1).max(80)).max(30).catch([]),
  needsSponsorship: z.boolean().catch(false),
});
export type WorkPermit = z.infer<typeof workPermitSchema>;

/** Whether they hold a driving licence, and which class ("B"); held is null when not said. Profile.drivingLicence */
export const drivingLicenceSchema = z.object({
  held: z.boolean().nullable().catch(null),
  type: z.string().trim().max(40).catch(""),
});
export type DrivingLicence = z.infer<typeof drivingLicenceSchema>;

/** The target roles as stored (Profile.targetRoles): a list of job titles. */
export const targetRolesSchema = z.array(z.string().trim().min(1).max(120)).max(20).catch([]);

export type JobPreferences = {
  targetRoles: string[];
  /** Gross a year, in salaryCurrency; null when not said. */
  salaryExpectationMin: number | null;
  salaryExpectationTarget: number | null;
  /** An ISO 4217 code, "EUR"; "" when not said. */
  salaryCurrency: string;
  githubUrl: string;
  portfolioUrl: string;
  /** As the user says it: "1 month". */
  noticePeriod: string;
  /** "YYYY-MM-DD", or null when not said. */
  availableFrom: string | null;
  workPermit: WorkPermit;
  drivingLicence: DrivingLicence;
};

/** The fields about the person, the same in every profile. */
export const SHARED_PREFERENCES = ["githubUrl", "portfolioUrl", "noticePeriod", "availableFrom", "workPermit", "drivingLicence"] as const satisfies readonly (keyof JobPreferences)[];

export const EMPTY_PREFERENCES: JobPreferences = {
  targetRoles: [],
  salaryExpectationMin: null,
  salaryExpectationTarget: null,
  salaryCurrency: "",
  githubUrl: "",
  portfolioUrl: "",
  noticePeriod: "",
  availableFrom: null,
  workPermit: { eu: false, countries: [], needsSponsorship: false },
  drivingLicence: { held: null, type: "" },
};

/** The Profile columns these are read from. */
export const PREFERENCE_SELECT = {
  targetRoles: true,
  salaryExpectationMin: true,
  salaryExpectationTarget: true,
  salaryCurrency: true,
  githubUrl: true,
  portfolioUrl: true,
  noticePeriod: true,
  availableFrom: true,
  workPermit: true,
  drivingLicence: true,
} as const;

type PreferenceRow = {
  targetRoles: unknown;
  salaryExpectationMin: number | null;
  salaryExpectationTarget: number | null;
  salaryCurrency: string;
  githubUrl: string;
  portfolioUrl: string;
  noticePeriod: string;
  availableFrom: Date | null;
  workPermit: unknown;
  drivingLicence: unknown;
};

/** A Profile row's preferences, with anything unreadable as empty. */
export function preferencesFromRow(row: PreferenceRow): JobPreferences {
  return {
    targetRoles: targetRolesSchema.parse(row.targetRoles),
    salaryExpectationMin: row.salaryExpectationMin,
    salaryExpectationTarget: row.salaryExpectationTarget,
    salaryCurrency: row.salaryCurrency,
    githubUrl: row.githubUrl,
    portfolioUrl: row.portfolioUrl,
    noticePeriod: row.noticePeriod,
    availableFrom: row.availableFrom ? row.availableFrom.toISOString().slice(0, 10) : null,
    workPermit: workPermitSchema.catch(EMPTY_PREFERENCES.workPermit).parse(row.workPermit),
    drivingLicence: drivingLicenceSchema.catch(EMPTY_PREFERENCES.drivingLicence).parse(row.drivingLicence),
  };
}

/** The Profile columns to write for the shared preferences. */
export function sharedPreferenceData(preferences: Pick<JobPreferences, (typeof SHARED_PREFERENCES)[number]>) {
  return {
    githubUrl: preferences.githubUrl,
    portfolioUrl: preferences.portfolioUrl,
    noticePeriod: preferences.noticePeriod,
    availableFrom: preferences.availableFrom ? new Date(`${preferences.availableFrom}T00:00:00Z`) : null,
    workPermit: preferences.workPermit,
    drivingLicence: preferences.drivingLicence,
  };
}

/** "45,000 EUR", "45,000–55,000 EUR", or "" without an amount. */
export function formatSalary(min: number | null, max: number | null, currency: string): string {
  const amount = (value: number) => value.toLocaleString("en-US");
  const range = min !== null && max !== null && max !== min ? `${amount(min)}–${amount(max)}` : min !== null ? amount(min) : max !== null ? amount(max) : "";
  return range && currency ? `${range} ${currency}` : range;
}

/** "EU/EEA, United Kingdom; needs sponsorship elsewhere", or "" when not said. */
export function workPermitLine(permit: WorkPermit): string {
  const where = [permit.eu ? "EU/EEA" : "", ...permit.countries].filter(Boolean).join(", ");
  if (!where) return permit.needsSponsorship ? "needs sponsorship" : "";
  return `${where}${permit.needsSponsorship ? "; needs sponsorship elsewhere" : ""}`;
}

/** "Yes (B)", "No", or "" when not said. */
export function drivingLicenceLine(licence: DrivingLicence): string {
  if (licence.held === null) return "";
  if (!licence.held) return "No";
  return licence.type ? `Yes (${licence.type})` : "Yes";
}

/**
 * What answering a form, a question or a recruiter's mail may use, for the
 * AI: only what the user filled in, or null when there's nothing. The links
 * stay out, as the profile's other links do.
 */
export function preferencesForPrompt(preferences: JobPreferences | undefined): Record<string, string | string[]> | null {
  if (!preferences) return null;
  const entries: [string, string | string[]][] = [
    ["targetRoles", preferences.targetRoles],
    [
      "salaryExpectation",
      [
        preferences.salaryExpectationMin !== null && `at least ${formatSalary(preferences.salaryExpectationMin, null, preferences.salaryCurrency)}`,
        preferences.salaryExpectationTarget !== null && `aiming for ${formatSalary(preferences.salaryExpectationTarget, null, preferences.salaryCurrency)}`,
      ]
        .filter(Boolean)
        .join(", ")
        .concat(preferences.salaryExpectationMin !== null || preferences.salaryExpectationTarget !== null ? " gross a year" : ""),
    ],
    ["noticePeriod", preferences.noticePeriod],
    ["availableFrom", preferences.availableFrom ?? ""],
    ["workPermit", workPermitLine(preferences.workPermit)],
    ["drivingLicence", drivingLicenceLine(preferences.drivingLicence)],
  ];
  const filled = entries.filter(([, value]) => (Array.isArray(value) ? value.length > 0 : value.trim() !== ""));
  return filled.length > 0 ? Object.fromEntries(filled) : null;
}

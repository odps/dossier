import type { JobPreferences } from "@/lib/job-preferences";

// (Xperia fork) The profile fields application forms ask for that a resume
// doesn't say (GitHub, portfolio, salary expectation, notice period, start
// date, work permit, driving licence, target roles), as form text. They're
// the profile's job preferences (src/lib/job-preferences.ts), turned into
// text by preferenceExtras(); profileExtrasFrom() also takes other sources,
// the first that has a field winning.

/** The extra fields, as text for a form. */
export type ProfileExtras = {
  githubUrl: string;
  portfolioUrl: string;
  salaryExpectationMin: string;
  salaryExpectationTarget: string;
  salaryCurrency: string;
  noticePeriod: string;
  /** YYYY-MM-DD when it's a date, else as written. */
  availableFrom: string;
  workPermit: string;
  drivingLicence: string;
  /** Comma-separated. */
  targetRoles: string;
};

const EXTRA_FIELDS = [
  "githubUrl",
  "portfolioUrl",
  "salaryExpectationMin",
  "salaryExpectationTarget",
  "salaryCurrency",
  "noticePeriod",
  "availableFrom",
  "workPermit",
  "drivingLicence",
  "targetRoles",
] as const satisfies readonly (keyof ProfileExtras)[];

/** Any stored value as form text: dates as YYYY-MM-DD, lists comma-separated, yes/no for flags. */
export function asText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" || typeof value === "bigint") return String(value);
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? "" : value.toISOString().slice(0, 10);
  if (Array.isArray(value)) return value.map(asText).filter(Boolean).join(", ");
  // Prisma's Decimal and the like.
  if (typeof value === "object" && typeof (value as { toString?: unknown }).toString === "function") {
    const text = String(value);
    return text === "[object Object]" ? "" : text;
  }
  return "";
}

/** A field by name from the first source that has it: an object with that property, or key/value rows. */
function pick(sources: readonly unknown[], field: string): string {
  for (const source of sources) {
    if (!source || typeof source !== "object") continue;
    if (Array.isArray(source)) {
      const row = source.find((entry): entry is { key: string; value: unknown } => Boolean(entry) && typeof entry === "object" && (entry as { key?: unknown }).key === field);
      const text = row ? asText(row.value) : "";
      if (text) return text;
      continue;
    }
    const text = asText((source as Record<string, unknown>)[field]);
    if (text) return text;
  }
  return "";
}

/**
 * The extra fields from the sources that may hold them, the first that has
 * each winning: pass the Profile row, the ProfileField rows and the loaded
 * profile's basics, in that order.
 */
export function profileExtrasFrom(...sources: unknown[]): ProfileExtras {
  return Object.fromEntries(EXTRA_FIELDS.map((field) => [field, pick(sources, field)])) as ProfileExtras;
}

/** The profile's job preferences as form text; what isn't said stays out. */
export function preferenceExtras(preferences: JobPreferences | undefined): Partial<ProfileExtras> {
  if (!preferences) return {};
  const { workPermit, drivingLicence } = preferences;
  const permit = [
    workPermit.eu ? "Can work in the EU/EEA" : "",
    workPermit.countries.length > 0 ? `Can work in ${workPermit.countries.join(", ")}` : "",
    workPermit.needsSponsorship ? "needs visa sponsorship elsewhere" : "",
  ].filter(Boolean);
  return {
    githubUrl: preferences.githubUrl,
    portfolioUrl: preferences.portfolioUrl,
    salaryExpectationMin: asText(preferences.salaryExpectationMin),
    salaryExpectationTarget: asText(preferences.salaryExpectationTarget),
    salaryCurrency: preferences.salaryCurrency,
    noticePeriod: preferences.noticePeriod,
    availableFrom: preferences.availableFrom ?? "",
    workPermit: permit.join("; "),
    drivingLicence: drivingLicence.held === null ? "" : drivingLicence.held ? drivingLicence.type.trim() || "Yes" : "No",
    targetRoles: preferences.targetRoles.join(", "),
  };
}

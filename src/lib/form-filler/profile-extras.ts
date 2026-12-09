// (Xperia fork) ─── TEMPORARY: switch to typed access after merging ────────────
//
// The profile fields application forms ask for that upstream Dossier doesn't
// have yet (GitHub, portfolio, salary expectation, notice period, start date,
// work permit, driving licence, target roles) are being added on another
// branch. Until that's merged, this is the ONLY place that reads them, and it
// reads them defensively, by name, from whatever holds them (the Profile row,
// the ProfileField rows or the loaded profile), so it compiles and works
// before and after that change: before it, every value is "".
//
// After the merge: replace `pick()` with the typed fields (e.g.
// `profile.githubUrl`), drop the `Record<string, unknown>` casts, and keep
// `profileExtrasFrom()`'s output the same, so nothing else changes.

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

import { countryNames } from "@/lib/job-search/countries";
import { experienceLevelOf, yearsAskedFor } from "@/lib/job-search/experience";
import { workableFrom } from "@/lib/job-search/regions";
import type { FoundPosting, SearchQuery } from "@/lib/job-search/search";
import { remoteFromText } from "@/lib/job-search/text";
import { PROFILE_LEVELS, type LevelRange, type ProfileLevel } from "@/lib/profile-levels";
import type { Workplace } from "@/lib/profile-workplace";

import type { FitSkip } from "./candidates";

// What the job agent leaves out before scoring (audit §3, priority 6): a
// posting somewhere the profile doesn't work, or two or more levels away
// from its levels. Scoring would cap these anyway (a location it can't take,
// a seniority gap of two steps), but only after spending a score, and a run
// could still prepare a draft for an on-site job in another city. Cheap and
// careful: a posting that doesn't say where or what level stays in.

/** What a profile says about where and at what level it works, with the shared address. */
export type FitProfile = { levels: LevelRange | null; workplace: Workplace; city: string; country: string; /** (Xperia fork) Months of relevant work; missing or null when not known. */ relevantMonths?: number | null };

const fold = (text: string) =>
  ` ${text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()} `;

/** Whether `place` names `name` as whole words: "Paterna, Valencia" names "Valencia", "Valenciana" doesn't. */
const names = (place: string, name: string) => fold(name).trim() !== "" && fold(place).includes(fold(name));

const STEPS = PROFILE_LEVELS.map((level) => level.value);

/** How many steps a level is outside a range: 0 within it. */
export function levelGap(level: ProfileLevel, range: LevelRange): number {
  const at = STEPS.indexOf(level);
  const from = STEPS.indexOf(range.from);
  const to = STEPS.indexOf(range.to);
  return at < from ? from - at : at > to ? at - to : 0;
}

/** (Xperia fork) Years short of what's asked from which no application is worth it: the odds stop at 4 of 10 there (src/lib/scoring/options.ts). */
const YEARS_TOO_FEW = 3.5;

/** Whether a place says only a country ("Spain", "España"), which says nothing about the city. */
function onlyCountry(place: string): boolean {
  const text = fold(place).trim();
  return text !== "" && countryNames().has(text);
}

/**
 * Why the agent leaves a posting out for this profile, or null to score it.
 * On-site and hybrid postings must name the profile's city (portals give the
 * province too: "Paterna, Valencia"), the search's place, one of its other
 * places, or where it would move; portals' distances aren't trusted, since
 * some give far-away postings too. Remote ones must be open to the profile's
 * country or countries. What's left out is still in Positions.
 */
export function fitSkip(posting: FoundPosting, profile: FitProfile, query: Pick<SearchQuery, "place" | "remoteOnly">): FitSkip | null {
  if (profile.levels) {
    const level = experienceLevelOf(posting);
    if (level && levelGap(level, profile.levels) >= 2) return "level";
  }
  // (Xperia fork) The years say it even within the levels: "5+ years" with a year and a half of this kind of work. Not known, it stays in.
  if (typeof profile.relevantMonths === "number") {
    const asked = yearsAskedFor(posting.description);
    if (asked !== null && asked - profile.relevantMonths / 12 >= YEARS_TOO_FEW) return "years";
  }

  const { workplace } = profile;
  const remote = posting.remote ?? remoteFromText(posting.place, posting.title);
  if (remote === true) {
    if (!workplace.modes.includes("REMOTE")) return "remote";
    if (workplace.remoteOpenTo === "anywhere") return null;
    const countries = workplace.remoteOpenTo === "countries" ? [...workplace.remoteCountries, profile.country] : [profile.country];
    const from = countries.filter(Boolean);
    return from.length === 0 || from.some((country) => workableFrom(posting.place, country)) ? null : "remote";
  }

  const onSite = workplace.modes.includes("ONSITE") || workplace.modes.includes("HYBRID");
  // Not remote by what the portal says: the profile has to take on-site or hybrid work.
  if (!onSite) return remote === false ? "onsite" : null;
  // A search for remote work only, or a posting that doesn't say where or only names the country: nothing to go on.
  if (query.remoteOnly || !posting.place.trim() || onlyCountry(posting.place)) return null;
  const places = [profile.city, query.place, ...workplace.otherPlaces, ...(workplace.relocate ? workplace.relocatePlaces : [])].filter((place) => place.trim());
  if (places.length === 0) return null;
  return places.some((place) => names(posting.place, place)) ? null : "place";
}

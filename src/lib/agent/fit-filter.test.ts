import { describe, expect, it } from "vitest";

import type { FoundPosting } from "@/lib/job-search/search";
import { DEFAULT_WORKPLACE, type Workplace } from "@/lib/profile-workplace";

import { fitSkip, levelGap, type FitProfile } from "./fit-filter";

const posting = (title: string, place: string, remote: boolean | null = false, extra: Partial<FoundPosting> = {}): FoundPosting => ({
  source: "JSEARCH",
  externalId: title,
  title,
  company: "Huerta Digital",
  place,
  remote,
  salary: "",
  postedAt: null,
  url: "",
  via: "",
  description: "",
  complete: false,
  ...extra,
});

const profile = (workplace: Partial<Workplace> = {}, extra: Partial<FitProfile> = {}): FitProfile => ({
  levels: { from: "junior", to: "mid" },
  workplace: { ...DEFAULT_WORKPLACE, ...workplace },
  city: "Valencia",
  country: "es",
  ...extra,
});

const search = { place: "Valencia", remoteOnly: false };

describe("what the job agent leaves out before scoring (audit §3)", () => {
  it("counts the steps a level is outside the profile's", () => {
    expect(levelGap("mid", { from: "junior", to: "mid" })).toBe(0);
    expect(levelGap("senior", { from: "junior", to: "mid" })).toBe(1);
    expect(levelGap("lead", { from: "junior", to: "mid" })).toBe(2);
    expect(levelGap("intern", { from: "mid", to: "senior" })).toBe(2);
  });

  it("leaves out postings two or more levels away, and keeps those one away or that don't say", () => {
    expect(fitSkip(posting("Jefe de Proyecto", "Valencia"), profile(), search)).toBe("level");
    expect(fitSkip(posting("Director/a de Operaciones", "Valencia"), profile(), search)).toBe("level");
    expect(fitSkip(posting("Desarrollador Sénior", "Valencia"), profile(), search)).toBeNull();
    expect(fitSkip(posting("Desarrollador", "Valencia"), profile(), search)).toBeNull();
    expect(fitSkip(posting("Becario de desarrollo", "Valencia"), profile({}, { levels: { from: "mid", to: "senior" } }), search)).toBe("level");
    // A profile whose levels aren't chosen yet: nothing to compare with.
    expect(fitSkip(posting("Jefe de Proyecto", "Valencia"), profile({}, { levels: null }), search)).toBeNull();
  });

  it("leaves out a posting that asks for far more years than the profile has in this kind of work (Xperia fork)", () => {
    const asks = (years: number) => posting("Data Engineer", "Valencia", false, { description: `You have at least ${years} years of experience with data.` });
    const levels = { from: "junior", to: "senior" } as const;
    expect(fitSkip(asks(5), profile({}, { levels, relevantMonths: 17 }), search)).toBe("years");
    expect(fitSkip(asks(4), profile({}, { levels, relevantMonths: 17 }), search)).toBeNull();
    expect(fitSkip(asks(5), profile({}, { levels, relevantMonths: 18 }), search)).toBe("years");
    expect(fitSkip(asks(5), profile({}, { levels, relevantMonths: 19 }), search)).toBeNull();
    // Not known: the years don't say anything.
    expect(fitSkip(asks(9), profile({}, { levels, relevantMonths: null }), search)).toBeNull();
    expect(fitSkip(asks(9), profile({}, { levels }), search)).toBeNull();
  });

  it("leaves out on-site and hybrid postings in another city, and keeps those in the city or its province", () => {
    expect(fitSkip(posting("Desarrollador", "Madrid, Spain"), profile(), search)).toBe("place");
    expect(fitSkip(posting("Desarrollador", "Berlin, Germany"), profile(), search)).toBe("place");
    expect(fitSkip(posting("Desarrollador", "Paterna, Valencia/València"), profile(), search)).toBeNull();
    expect(fitSkip(posting("Desarrollador", "València"), profile(), search)).toBeNull();
    // A posting that doesn't say where, or only says the country, stays.
    expect(fitSkip(posting("Desarrollador", ""), profile(), search)).toBeNull();
    expect(fitSkip(posting("Desarrollador", "España"), profile(), search)).toBeNull();
    // Other places, and where it would move.
    expect(fitSkip(posting("Desarrollador", "Madrid"), profile({ otherPlaces: ["Madrid"] }), search)).toBeNull();
    expect(fitSkip(posting("Desarrollador", "Barcelona"), profile({ relocate: true, relocatePlaces: ["Barcelona"] }), search)).toBeNull();
    expect(fitSkip(posting("Desarrollador", "Barcelona"), profile({ relocate: false, relocatePlaces: ["Barcelona"] }), search)).toBe("place");
    // The search's own place counts as one the profile takes.
    expect(fitSkip(posting("Desarrollador", "Alicante"), profile(), { place: "Alicante", remoteOnly: false })).toBeNull();
    // Without a city at all there's nothing to compare with.
    expect(fitSkip(posting("Desarrollador", "Madrid"), profile({}, { city: "" }), { place: "", remoteOnly: false })).toBeNull();
  });

  it("keeps remote postings open to the profile's country, and leaves out the rest", () => {
    expect(fitSkip(posting("Desarrollador", "Madrid", true), profile(), search)).toBeNull();
    expect(fitSkip(posting("Desarrollador", "Remote - Spain", null), profile(), search)).toBeNull();
    expect(fitSkip(posting("Developer", "Remote - USA", true), profile(), search)).toBe("remote");
    expect(fitSkip(posting("Developer", "Remote - USA", true), profile({ remoteOpenTo: "anywhere" }), search)).toBeNull();
    expect(fitSkip(posting("Developer", "Remote - Germany", true), profile({ remoteOpenTo: "countries", remoteCountries: ["de"] }), search)).toBeNull();
    expect(fitSkip(posting("Developer", "Remote - EU", true), profile(), search)).toBeNull();
    expect(fitSkip(posting("Desarrollador", "Madrid", true), profile({ modes: ["ONSITE", "HYBRID"] }), search)).toBe("remote");
  });

  it("leaves out on-site work for a profile that only works remotely", () => {
    const remoteOnly = profile({ modes: ["REMOTE"] });
    expect(fitSkip(posting("Desarrollador", "Valencia", false), remoteOnly, search)).toBe("onsite");
    expect(fitSkip(posting("Desarrollador", "Valencia", null), remoteOnly, search)).toBeNull();
    expect(fitSkip(posting("Desarrollador", "Valencia (100% remoto)", null), remoteOnly, search)).toBeNull();
  });
});

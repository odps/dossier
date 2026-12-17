import { describe, expect, it } from "vitest";

import { breakdownOf } from "@/lib/fit";

import { addUp, type Breakdown, type FactorAnswers, type FitContext, type RequirementAnswer } from "./factors";
import { gapsOf, oddsOf } from "./options";
import { JUDGED, JUDGED_MONTHS } from "./options.test-data";

const context = (over: Partial<FitContext> = {}): FitContext => ({ seniority: "fits", location: "fits", thin: false, relevantMonths: 17, relevantGuessed: false, paidMonths: 60, ...over });
const requirement = (text: string, over: Partial<RequirementAnswer> = {}): RequirementAnswer => ({ text, mustHave: true, covered: true, evidence: null, ...over });
/** A breakdown whose factors come to `share` out of 100. */
const at = (share: number, over: Partial<Breakdown> = {}): Breakdown => ({
  factors: [{ factor: "work", points: share, max: 100, reason: "" }],
  cap: null,
  requirements: [requirement("SQL")],
  context: context(),
  ...over,
});

describe("the odds against a person's (Xperia fork)", () => {
  const judged = JUDGED.map(([musts, ofMusts, nices, ofNices, work, extra, education, seniority, location, years, expected]) => {
    const some = (count: number, of: number, mustHave: boolean) => Array.from({ length: of }, (_, index) => requirement(`${mustHave ? "Must" : "Nice"} ${index}`, { mustHave, covered: index < count }));
    const requirements = [...some(musts, ofMusts, true), ...some(nices, ofNices, false)];
    // The years are in a must-have: the last, which isn't covered unless it asks for none.
    if (years) requirements[ofMusts - 1].text = `${years}+ years of experience`;
    const answers: FactorAnswers = {
      requirements,
      work: { value: work / 3, reason: "" },
      extra: { value: extra / 3, reason: "" },
      education: { value: education / 2, reason: "" },
      seniority: { fit: seniority, reason: "" },
      location: { fit: location, reason: "" },
      thin: false,
    };
    return { odds: oddsOf({ ...addUp(answers).breakdown, context: context({ seniority, location, relevantMonths: JUDGED_MONTHS }) })!.score, expected };
  });

  it("never puts a posting with poor chances over 5, and finds most of the good ones", () => {
    expect(judged).toHaveLength(66);
    expect(judged.filter(({ odds, expected }) => expected <= 3 && odds > 5)).toEqual([]);
    const good = judged.filter(({ expected }) => expected >= 6);
    expect(good.filter(({ odds }) => odds >= 6).length).toBeGreaterThanOrEqual(17);
    expect(good).toHaveLength(19);
  });

  it("is within one of the person's nine times out of ten or nearly", () => {
    expect(judged.filter(({ odds, expected }) => Math.abs(odds - expected) <= 1).length).toBeGreaterThanOrEqual(58);
    expect(judged.reduce((sum, { odds, expected }) => sum + Math.abs(odds - expected), 0) / judged.length).toBeLessThan(0.65);
  });
});

describe("oddsOf (Xperia fork)", () => {
  it("follows the points without caps, between 1 and 10", () => {
    expect([0, 35, 50, 66, 70, 76, 84, 93, 100].map((share) => oddsOf(at(share))!.score)).toEqual([1, 1, 2, 4, 5, 6, 7, 8, 10]);
    // The cap holds the 0–100 score down, not the odds.
    expect(oddsOf(at(93, { cap: { at: 49, reason: "2 must-haves you don't show." } }))!.score).toBe(8);
    // A factor that couldn't be judged has no weight.
    expect(oddsOf(at(93, { factors: [{ factor: "work", points: 25, max: 25, reason: "" }, { factor: "education", points: 0, max: 0, reason: "" }] }))!.score).toBe(10);
  });

  it.each<[Partial<FitContext>, number, RegExp]>([
    [{ location: "cannot" }, 1, /can't work/],
    [{ seniority: "far-above" }, 3, /far above/],
    [{ seniority: "far-below" }, 3, /far below/],
    [{ seniority: "above" }, 5, /a step above/],
    [{ location: "cannot", seniority: "above" }, 1, /can't work/],
  ])("is held down by %o", (over, score, reason) => {
    expect(oddsOf(at(100, { context: context(over) }))).toMatchObject({ score, ceiling: { at: score, reason: expect.stringMatching(reason) } });
  });

  it("is held down by the years missing, from two and a half on", () => {
    const asks = (years: number, months: number | null, covered = false) => oddsOf(at(100, { requirements: [requirement(`${years} years of experience`, { covered })], context: context({ relevantMonths: months }) }))!;
    expect(asks(5, 17)).toMatchObject({ score: 4, askedYears: 5, ceiling: { at: 4, reason: "It asks for 5 years; you have 17 months in this kind of work." } });
    expect(asks(4, 17)).toMatchObject({ score: 5, ceiling: { at: 5 } });
    // Postings that ask for 3 often take less.
    expect(asks(3, 17)).toMatchObject({ score: 10, ceiling: null, askedYears: 3 });
    expect(asks(8, 42).ceiling?.reason).toBe("It asks for 8 years; you have 3.5 years in this kind of work.");
    expect(asks(5, 12).ceiling?.reason).toContain("you have 1 year in");
    // Not known, or shown by a skill's own years: nothing to hold it down.
    expect(asks(5, null)).toMatchObject({ score: 10, ceiling: null });
    expect(asks(5, 17, true)).toMatchObject({ score: 10, ceiling: null, askedYears: 5 });
    // Only what it requires counts.
    expect(oddsOf(at(100, { requirements: [requirement("SQL"), requirement("8 years in banking", { mustHave: false, covered: false })] }))).toMatchObject({ ceiling: null, askedYears: null });
  });

  it("names a ceiling only when it lowered them", () => {
    expect(oddsOf(at(58, { context: context({ seniority: "above" }) }))).toMatchObject({ score: 3, ceiling: null });
    expect(oddsOf(at(70, { context: context({ seniority: "above" }) }))).toMatchObject({ score: 5, ceiling: null });
  });

  it("lists up to four must-haves the profile doesn't show, not the ones it shows in part", () => {
    const missing = (text: string) => requirement(text, { covered: false });
    const requirements = [missing("A"), requirement("B", { covered: false, partial: true }), missing("C"), requirement("D", { mustHave: false, covered: false }), missing("E"), missing("F"), missing("G")];
    expect(oddsOf(at(50, { requirements }))!.gaps).toEqual(["A", "C", "E", "F"]);
  });

  it("tells too few years from what isn't in the profile, once the relevant months are known", () => {
    const requirements = [requirement("5 years in data", { covered: false }), requirement("Docker", { covered: false })];
    expect(oddsOf(at(50, { requirements }))!.gaps).toEqual(["Docker"]);
    expect(gapsOf(at(50, { requirements })).years).toEqual([requirements[0]]);
    expect(oddsOf(at(50, { requirements, context: context({ relevantMonths: null }) }))!.gaps).toEqual(["5 years in data", "Docker"]);
  });

  it("takes a skill the profile doesn't mention as not in the profile, even when the line asks for years of it", () => {
    const kubernetes = requirement("3+ years with Kubernetes", { covered: false, skill: "Kubernetes" });
    const python = requirement("3+ years with Python", { covered: false, skill: "Python", evidence: "17 months of relevant work (asks for 3 years)" });
    expect(gapsOf(at(50, { requirements: [kubernetes, python] }))).toEqual({ years: [python], unknown: [kubernetes] });
  });

  it("is null without requirements, without points and for too thin a posting", () => {
    expect(oddsOf(null)).toBeNull();
    expect(oddsOf(at(90, { requirements: [] }))).toBeNull();
    expect(oddsOf(at(90, { factors: [] }))).toBeNull();
    expect(oddsOf(at(90, { context: context({ thin: true }) }))).toBeNull();
  });

  it("reads scores from before it, without ceilings", () => {
    const stored = breakdownOf({
      factors: [{ factor: "requirements", points: 35, max: 35, reason: "All." }, { factor: "seniority", points: 7.5, max: 15, reason: "A step above." }],
      cap: null,
      requirements: [{ text: "8 years in data", mustHave: true, covered: true, evidence: "x" }],
    });
    expect(oddsOf(stored)).toEqual({ score: 7, ceiling: null, gaps: [], askedYears: 8 });
  });

  it("holds scores from before it down by what their points still show", () => {
    const stored = (factors: Breakdown["factors"], cap: Breakdown["cap"] = null) =>
      oddsOf(breakdownOf({ factors: [{ factor: "requirements", points: 35, max: 35, reason: "All." }, ...factors], cap, requirements: [{ text: "SQL", mustHave: true, covered: true, evidence: "x" }] }));
    expect(stored([{ factor: "location", points: 0, max: 10, reason: "" }])).toMatchObject({ score: 1, ceiling: { at: 1, reason: expect.stringMatching(/can't work/) } });
    expect(stored([{ factor: "seniority", points: 0, max: 15, reason: "" }])).toMatchObject({ score: 3, ceiling: { at: 3, reason: expect.stringMatching(/far from/) } });
    expect(stored([{ factor: "location", points: 5, max: 10, reason: "" }])).toMatchObject({ ceiling: null });
    // Too thin a posting to judge, as its cap says.
    expect(stored([], { at: 60, reason: "The posting says too little to judge." })).toBeNull();
  });
});

import { describe, expect, it } from "vitest";

import type { FactorAnswers, RequirementAnswer } from "./factors";
import { requiredYears, shortOfYears, withYears, yearsAskedInText, yearsInLine } from "./years";

describe("the years a line asks for (Xperia fork)", () => {
  it.each<[string, number | null]>([
    ["5+ years of product design", 5],
    ["+3 años de experiencia en ingeniería de datos", 3],
    ["At least 5+ years of hands-on experience", 5],
    ["Al menos 5 años", 5],
    ["5 o más años con bases de datos", 5],
    ["5 or more years with databases", 5],
    ["mínimo tres años", 3],
    ["At least four years with React", 4],
    ["Cinco (5) años de experiencia", 5],
    ["1 año de experiencia", 1],
    ["One year in support", 1],
    ["2.5 years with SQL", 2.5],
    ["Minimum of 6 yrs. in Python", 6],
    ["Alrededor de *4 años de experiencia*", 4],
    // A range asks for its least.
    ["Entre 3 y 6", null],
    ["Entre 3 y 6 años en datos", 3],
    ["between three and five years", 3],
    ["3 a 6 años", 3],
    ["3 o 4 años", 3],
    ["2–3 years in data engineering", 2],
    ["4-7+ years in ETL", 4],
    ["Experience from 4-11 years", 4],
    ["Experiencia de 0 a 2 años", 0],
    ["10-15 years leading teams", 10],
    // Several things asked for: the most. Two ways to meet it: the least.
    ["Al menos 5 años. 2 años con Python", 5],
    ["2 años en IA generativa y 1 año con herramientas", 2],
    ["5 years with Java or Kotlin and 2 years with Spring", 5],
    ["5+ years, or 3+ years with a master's degree", 3],
    // "y" only joins a range after "entre".
    ["Python 3 y 5 años de experiencia", 5],
    // Not what it asks for.
    ["Con más de 20 años de historia", null],
    ["We started 10 years ago", null],
    ["Creada hace 5 años", null],
    ["Our team doubled in the last 3 years", null],
    ["A 2-year warranty", null],
    ["A 4-year degree in engineering", null],
    ["Mayor de 12 años de edad", null],
    ["Ability to travel twice a year, up to two weeks", null],
    ["Conocimiento de ISO 27001", null],
    ["Licenciatura de 4 años en Informática", null],
    ["Bachelor's degree, a programme of 3 years", null],
    // What would only be nice isn't asked for, even in a must-have.
    ["3+ years of experience in Python; 5+ years is a plus", 3],
    ["2+ years with SQL, ideally 4", 2],
    ["Ideally 3 years in a bank", null],
    ["Python preferred. 3 years of experience", 3],
  ])("%s", (line, years) => {
    expect(yearsInLine(line)).toBe(years);
  });

  it("takes the most across lines, and nothing when none asks", () => {
    expect(requiredYears(["Al menos 5 años", "2 años con Python", "Inglés"])).toBe(5);
    expect(requiredYears(["Entre 3 y 6 años"])).toBe(3);
    expect(requiredYears(["Inglés"])).toBeNull();
    expect(requiredYears([])).toBeNull();
  });
});

describe("the years a posting's text asks for (Xperia fork)", () => {
  it("leaves out the company's own years", () => {
    expect(yearsAskedInText("Contamos con más de 20 años de experiencia.\nBuscamos a alguien con inglés.")).toBeNull();
    expect(yearsAskedInText("Con más de 10 años de experiencia en el sector, somos líderes.\n\n- 3 años de experiencia con SQL")).toBe(3);
    expect(yearsAskedInText("We have 8 years of experience in retail. You bring 2+ years with React.")).toBe(2);
    // "We are" in a sentence that asks is still asking.
    expect(yearsAskedInText("We are looking for someone with 4 years of experience.")).toBe(4);
  });

  it("leaves out what would only be nice", () => {
    expect(yearsAskedInText("- 2 years of experience with React\n- 5 years with Kafka is a plus")).toBe(2);
    expect(yearsAskedInText("- 2 años de experiencia\n- Valorable: 5 años de experiencia en banca\n- 6 años con Kafka (deseable)")).toBe(2);
    expect(yearsAskedInText("Requisitos:\n- 2 años de experiencia\n\nSe valorará:\n- 5 años de experiencia en banca\n\nOfrecemos:\n- Contrato de 1 año")).toBe(2);
    expect(yearsAskedInText("Nice to have\n5 years with Kafka\nRequirements\n3 years with SQL")).toBe(3);
    // What's ideal there is where, not how long.
    expect(yearsAskedInText("At least 5+ years of hands-on experience, ideally in a bank.")).toBe(5);
    expect(yearsAskedInText("3 years of experience, Python is a plus")).toBe(3);
    expect(yearsAskedInText("4+ years of experience in business operations (retail preferred)")).toBe(4);
    expect(yearsAskedInText("Avec plus de 5 ans d'expérience")).toBe(5);
  });

  it("reads years without the word experience when they're asked for or listed, and only then", () => {
    expect(yearsAskedInText("- 5+ years in data engineering")).toBe(5);
    expect(yearsAskedInText("- 4+ years of professional software engineering in Python")).toBe(4);
    expect(yearsAskedInText("- 6+ years selling databases")).toBe(6);
    expect(yearsAskedInText("- Have 8+ years in product, or have founded a company")).toBe(8);
    expect(yearsAskedInText("- Al menos 3 años como desarrollador")).toBe(3);
    expect(yearsAskedInText("The plan runs over 3 years and covers two countries.")).toBeNull();
  });
});

const line = (text: string, more: Partial<RequirementAnswer> = {}): RequirementAnswer => ({ text, mustHave: true, covered: true, evidence: "5 years of paid work", skill: null, ...more });
const answers = (...requirements: RequirementAnswer[]): FactorAnswers => ({
  requirements,
  work: { value: 1, reason: "" },
  extra: { value: 1, reason: "" },
  education: { value: 1, reason: "" },
  seniority: { fit: "fits", reason: "" },
  location: { fit: "fits", reason: "" },
  thin: false,
});
const judged = (requirement: RequirementAnswer, relevantMonths: number | null, skillYears: [string, number][] = []) =>
  withYears(answers(requirement), { relevantMonths, skillYears: new Map(skillYears) }).requirements[0];

describe("years held against the profile's (Xperia fork)", () => {
  it("17 months are part of 2 years, and neither 3 nor 5", () => {
    expect(judged(line("2 years in data"), 17)).toEqual({ text: "2 years in data", mustHave: true, covered: false, partial: true, skill: null, evidence: "17 months of relevant work (asks for 2 years)" });
    expect(judged(line("3 years in data"), 17)).toEqual({ text: "3 years in data", mustHave: true, covered: false, skill: null, evidence: "17 months of relevant work (asks for 3 years)" });
    expect(judged(line("5 years in data", { covered: false, partial: true }), 17)).toMatchObject({ covered: false, evidence: "17 months of relevant work (asks for 5 years)" });
    expect(judged(line("5 years in data", { covered: false, partial: true }), 17)).not.toHaveProperty("partial");
  });

  it("only ever lowers: what's enough, what asks for no years and what was missing stay as they were", () => {
    for (const same of [line("1 year in data"), line("0 a 2 años en datos"), line("English"), line("5 years in data", { covered: false, evidence: null })]) expect(judged(same, 17)).toBe(same);
    expect(judged(line("2 years in data", { covered: false, partial: true, evidence: "x" }), 17).partial).toBe(true);
  });

  it("goes by the skill's own years when the profile gives them", () => {
    expect(judged(line("3 years with Java", { skill: "Java" }), 17, [["Java", 4]])).toMatchObject({ covered: true });
    expect(judged(line("5 años con React.js o Vue"), 17, [["React", 3], ["Vue", 1]])).toMatchObject({ covered: false, partial: true, evidence: "3 years with React (asks for 5 years)" });
    // "Go" in the text may be the verb; as the line's skill it isn't.
    expect(judged(line("3 years, and willing to go on call"), 17, [["Go", 5]]).covered).toBe(false);
    expect(judged(line("3 years with Golang", { skill: "Golang" }), 17, [["Go", 5]]).covered).toBe(true);
  });

  it("leaves its evidence so what it brought down can be told apart", () => {
    expect(shortOfYears(judged(line("3 years in data"), 17).evidence)).toBe(true);
    expect(shortOfYears(judged(line("2.5 years with Java", { skill: "Java" }), 17, [["Java", 1]]).evidence)).toBe(true);
    expect(shortOfYears("Docker (skill)")).toBe(false);
    expect(shortOfYears(null)).toBe(false);
  });

  it("changes nothing while the relevant months aren't known", () => {
    const before = answers(line("9 years in data"));
    expect(withYears(before, { relevantMonths: null, skillYears: new Map([["Data", 1]]) })).toBe(before);
  });
});

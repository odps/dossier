import { describe, expect, it } from "vitest";

import { cityKey, companyKey, compatiblePlaces, isBoardLink, maybeSameJob, sameJob, textOverlap, titleKey, type Comparable } from "./dedupe";

const text = (topic: string) =>
  `We are looking for someone to build ${topic} with us. You will work in a small team, ship often and talk to the people who use what we make. ` +
  "You know your way around TypeScript and React, care about accessibility and like to explain what you did. We offer a yearly budget for learning and four weeks of holidays.";

const posting = (extra: Partial<Comparable> = {}): Comparable => ({
  url: "https://careers.northwind.example/jobs/123",
  company: "Northwind GmbH",
  title: "Senior Frontend Engineer (m/w/d)",
  place: "10115 Berlin, Germany",
  remote: false,
  description: text("our shop"),
  ...extra,
});

describe("what postings are compared by (E22-6)", () => {
  it("knows a company without its legal form", () => {
    expect(companyKey("Zalando SE")).toBe("zalando");
    expect(companyKey("Acme GmbH & Co. KG")).toBe("acme");
    expect(companyKey("ACME Holding GmbH")).toBe("acme");
    expect(companyKey("Ernst & Young GmbH")).toBe("ernst and young");
    expect(companyKey("Société Générale SA")).toBe("societe generale");
    // A name that is only a legal form keeps it.
    expect(companyKey("AG")).toBe("ag");
  });

  it("knows a company without its Spanish and other legal forms, dotted or not", () => {
    for (const name of ["Acme", "Acme S.L.", "Acme, S.L.U.", "Acme SA", "Acme S.A.", "ACME S. A. U.", "Acme SL", "Acme GmbH", "Acme Ltd", "Acme Ltd.", "Acme Inc.", "Acme, Inc", "Acme SLL", "Acme S.L.L."]) {
      expect(companyKey(name), name).toBe("acme");
    }
    expect(companyKey("Mercadona, S.A.")).toBe("mercadona");
    expect(companyKey("AT&T")).toBe("at and t");
    // Two companies stay two.
    expect(companyKey("Acme Iberia S.L.")).toBe("acme iberia");
  });

  it("tells Spanish levels apart: a becario and a jefe de proyecto aren't the same job", () => {
    const base = { url: "", company: "Acme S.L.", place: "Valencia", remote: false, description: "" };
    expect(sameJob({ ...base, title: "Desarrollador Java" }, { ...base, company: "Acme, S.L.U.", title: "Desarrollador Java" })).toBe(3);
    expect(sameJob({ ...base, title: "Desarrollador Java Sénior" }, { ...base, title: "Desarrollador Java Júnior" })).toBeNull();
    expect(sameJob({ ...base, title: "Becario Desarrollador Java" }, { ...base, title: "Desarrollador Java" })).toBeNull();
    expect(sameJob({ ...base, title: "Jefe de Proyecto" }, { ...base, title: "Proyecto" })).toBeNull();
  });

  it("knows a title without its gender tag", () => {
    for (const title of ["Senior Frontend Engineer (m/w/d)", "Senior Frontend Engineer (f/m/x)", "Senior Frontend Engineer m/f/d", "Senior Frontend Engineer (all genders)", "senior frontend engineer"]) {
      expect(titleKey(title)).toBe("senior frontend engineer");
    }
    expect(titleKey("Softwareentwickler*in")).toBe("softwareentwickler");
  });

  it("knows a city by the place's first part, without a postcode", () => {
    expect(cityKey("10115 Berlin, Germany")).toBe("berlin");
    expect(cityKey("Berlin / Hybrid")).toBe("berlin");
    expect(cityKey("Berlin (Mitte)")).toBe("berlin");
    expect(cityKey("Düsseldorf")).toBe("dusseldorf");
    expect(cityKey("")).toBe("");
  });

  it("doesn't take a country, or working from home, for a city (Xperia fork)", () => {
    for (const place of ["Spain", "España", "Remote", "Remote - Spain", "Home Based - Spain", "100% remoto", "Teletrabajo"]) expect(cityKey(place), place).toBe("");
    expect(compatiblePlaces("Madrid, Spain", "Remote - Spain")).toBe(true);
    expect(compatiblePlaces("Paterna, Valencia", "Valencia")).toBe(true);
    expect(compatiblePlaces("Madrid; Barcelona", "Barcelona, Spain")).toBe(true);
    expect(compatiblePlaces("Madrid / Hybrid", "Barcelona / Hybrid")).toBe(false);
    expect(compatiblePlaces("San Francisco, CA", "Los Angeles, CA")).toBe(false);
  });

  it("tells a job board's link from the employer's", () => {
    for (const url of ["https://www.linkedin.com/jobs/view/1", "https://de.indeed.com/viewjob?jk=2", "https://www.adzuna.de/details/3", "https://www.stepstone.de/stellenangebote--x.html"]) expect(isBoardLink(url)).toBe(true);
    for (const url of ["https://careers.northwind.example/jobs/1", "https://jobs.lever.co/northwind/2", "https://boards.greenhouse.io/northwind/jobs/3", "not a link"]) expect(isBoardLink(url)).toBe(false);
  });

  it("measures how much two texts share", () => {
    expect(textOverlap(text("our shop"), text("our shop"))).toBe(1);
    expect(textOverlap(text("our shop"), "Something else entirely, about bread and baking.")).toBe(0);
  });
});

describe("the same job (E22-6)", () => {
  it("is the same apply link, tracking aside, for a title alike (layer 2)", () => {
    expect(sameJob(posting(), posting({ url: "https://careers.northwind.example/jobs/123?utm_source=linkedin", title: "Frontend Engineer, Senior", description: "" }))).toBe(2);
    expect(sameJob(posting(), posting({ title: "Senior Frontend Engineer (React)", description: "" }))).toBe(2);
  });

  it("isn't one careers page for every job", () => {
    expect(sameJob(posting({ url: "https://northwind.example/careers" }), posting({ url: "https://northwind.example/careers", title: "Senior Backend Engineer", description: text("payments") }))).toBeNull();
  });

  it("is the same title in the same city (layer 3)", () => {
    expect(sameJob(posting(), posting({ url: "https://www.adzuna.de/details/1", company: "Northwind", title: "Senior Frontend Engineer", place: "Berlin", description: "Short." }))).toBe(3);
    const remote = { place: "", remote: true };
    expect(sameJob(posting({ ...remote }), posting({ ...remote, url: "" }))).toBe(3);
  });

  it("is a similar title with mostly the same text in the same city (layer 4)", () => {
    expect(sameJob(posting({ url: "" }), posting({ url: "", title: "Senior Frontend Engineer – React" }))).toBe(4);
    // Too little text to tell.
    expect(sameJob(posting({ url: "", description: "Join us." }), posting({ url: "", title: "Senior Frontend Engineer – React", description: "Join us." }))).toBeNull();
  });

  it("isn't one company's template for another role", () => {
    expect(sameJob(posting({ url: "" }), posting({ url: "", title: "Senior Backend Engineer (m/w/d)" }))).toBeNull();
  });

  it("is never across companies, cities or levels", () => {
    expect(sameJob(posting(), posting({ company: "Contoso GmbH" }))).toBeNull();
    expect(sameJob(posting(), posting({ place: "Hamburg" }))).toBeNull();
    expect(sameJob(posting(), posting({ title: "Junior Frontend Engineer (m/w/d)" }))).toBeNull();
    expect(sameJob(posting(), posting({ title: "Frontend Engineer (m/w/d)" }))).toBeNull();
    // A different spelling of the city is a different city: better shown twice than hidden.
    expect(sameJob(posting({ place: "München" }), posting({ place: "Munich", url: "" }))).toBeNull();
  });

  it("needs a city for the same title, unless both are remote", () => {
    expect(sameJob(posting({ url: "" }), posting({ url: "", place: "" }))).toBeNull();
    expect(sameJob(posting({ url: "", place: "", remote: true }), posting({ url: "", place: "", remote: false }))).toBeNull();
    // A country isn't a city (Xperia fork): with the same words it's still the same place, as before; against a city it isn't known.
    expect(sameJob(posting({ url: "", place: "Spain" }), posting({ url: "", place: "Spain" }))).toBe(3);
    expect(sameJob(posting({ url: "", place: "Spain" }), posting({ url: "", place: "Madrid" }))).toBeNull();
    expect(sameJob(posting({ place: "Spain" }), posting({ place: "Madrid" }))).toBe(2);
  });
});

describe("maybe the same job under another company's name (Xperia fork)", () => {
  // Sentences of their own, so the overlap is the share of them two texts have in common.
  const sentences = (topic: string, count: number) => Array.from({ length: count }, (_, index) => `${topic}${index} builds ${topic}x${index * 3} for ${topic}y${index * 5} daily`);
  const body = (...parts: string[][]) => parts.flat().join(". ");
  const common = sentences("travel", 15);
  const job = (extra: Partial<Comparable> = {}) => posting({ url: "", title: "AI Engineer", place: "Palma, Spain", description: body(common, sentences("a", 4)), ...extra });

  it("is when an agency's name and the group's differ and one text names the other's company", () => {
    const one = job({ company: "HBX Group", description: body(common, sentences("a", 5)) });
    const other = job({ company: "hotelbedsgroup", description: body(common, ["Join HBX Group today"], sentences("b", 4)) });
    expect(textOverlap(one.description, other.description)).toBeGreaterThan(0.7);
    expect(textOverlap(one.description, other.description)).toBeLessThan(0.8);
    expect(maybeSameJob(one, other)).toBe(true);
    expect(maybeSameJob(other, one)).toBe(true);
    // Without the name, that much in common may be a template.
    expect(maybeSameJob(one, { ...other, description: body(common, sentences("b", 5)) })).toBe(false);
  });

  it("isn't for two companies of a group that share a template", () => {
    const parent = job({ company: "Allianz", description: body(common, sentences("a", 5)) });
    const child = job({ company: "Allianz Technology", description: body(common, ["Join Allianz today"], sentences("b", 4)) });
    expect(maybeSameJob(parent, child)).toBe(false);
  });

  it("needs the same title, level and place, and enough text", () => {
    const one = job({ company: "Acme" });
    const copy = job({ company: "Contoso" });
    expect(maybeSameJob(one, copy)).toBe(true);
    expect(maybeSameJob(one, { ...copy, place: "Spain" })).toBe(true);
    expect(maybeSameJob(one, { ...copy, title: "Senior AI Engineer" })).toBe(false);
    expect(maybeSameJob(one, { ...copy, title: "Data Engineer" })).toBe(false);
    expect(maybeSameJob(one, { ...copy, place: "Madrid" })).toBe(false);
    expect(maybeSameJob({ ...one, description: "Join us." }, { ...copy, description: "Join us." })).toBe(false);
    // The same company twice is sameJob's to say, so Not the same job holds.
    expect(maybeSameJob(one, { ...copy, company: "Acme S.L." })).toBe(false);
  });
});

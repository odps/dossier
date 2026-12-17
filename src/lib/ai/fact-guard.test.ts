import { describe, expect, it } from "vitest";

import { demoProfile } from "@/lib/demo-profile";

import sample from "../../../prisma/seed/prototype-sample.json";

import { askedTerms, checkFacts, factSources, guardSources, guardUnits, lostFacts, mentions, sourcesFor, unverifiedFacts, withContext } from "./fact-guard";

const profile = demoProfile();
const extracted = {
  title: "Senior Product Designer · Ledgerly",
  company: "Ledgerly",
  role: "Senior Product Designer",
  location: "Amsterdam",
  mode: "Hybrid · 3 days in office",
  salary: "€75,000–€90,000",
  deadline: "2026-10-15",
  requirements: [],
  asksForReferences: false,
  language: "English",
};
const sources = sourcesFor(profile, extracted, sample.ledgerly.posting, 11);
const check = (text: string) => unverifiedFacts(text, sources);

describe("the fact guard (E6-6)", () => {
  it("lets through what the profile says, however it's formatted", () => {
    expect(check("Led the redesign of a portal used by 4,000+ dispatchers")).toEqual([]);
    expect(check("Led the redesign of a portal used by 4000 dispatchers")).toEqual([]);
    expect(check("Grew the note-taking app to 120k users")).toEqual([]);
    expect(check("Designed the app to 120,000 users")).toEqual([]);
    expect(check("Product designer with nine years of experience")).toEqual([]);
    expect(check("Product designer with 9 years of experience")).toEqual([]);
    expect(check("Mentored three junior designers at Northwind Logistics since Mar 2021.")).toEqual([]);
  });

  it("flags numbers the profile doesn't back", () => {
    expect(check("Led a team of 12 designers")).toEqual(["12"]);
    expect(check("Cut support tickets by 30%")).toEqual(["30%"]);
    expect(check("Managed a budget of €2.5m")).toEqual(["2.5m"]);
  });

  it("flags employers, schools and tools that aren't in the profile or the posting", () => {
    expect(check("Before Northwind, I worked at Google and studied at Stanford.")).toEqual(["Google", "Stanford"]);
    expect(check("Built dashboards in Tableau and ran A/B tests in Optimizely")).toEqual(["Tableau", "Optimizely"]);
  });

  it("ignores capitals that start a sentence or a bullet, and months, and 'I'", () => {
    expect(check("Excited to apply. Happily, I'm based in Rotterdam.\n- Shipped the carrier portal in March")).toEqual([]);
  });

  it("knows the posting's own names and the years of experience the profile adds up to", () => {
    expect(check("I'd love to help Ledgerly's payments team in Amsterdam.")).toEqual([]);
    expect(check("Eleven years of design, 11 in total.")).toEqual([]);
    expect(check("Twenty years of design")).toEqual(["Twenty"]);
  });

  it("flags acronyms and credentials the profile doesn't have", () => {
    const uncertified = sourcesFor({ ...profile, certifications: [] }, extracted, sample.ledgerly.posting, 11);
    expect(unverifiedFacts("An MBA and a certified scrum master", uncertified)).toEqual(["MBA", "certified"]);
    // Jane is certified in accessibility (#293).
    expect(check("A Certified Accessibility Specialist since 2022")).toEqual([]);
    expect(check("An MSc in Design for Interaction from TU Delft")).toEqual([]);
    expect(check("Knows WCAG 2.2 well")).toEqual([]);
  });

  it("takes what the candidate's own sections say as true (#298)", () => {
    const item = { id: "i1", title: "Chartered MBA, 2009", subtitle: "", startYear: null, startMonth: null, endYear: null, endMonth: null, current: false, details: "", link: "", onResumes: true };
    const backed = sourcesFor({ ...profile, customSections: [{ id: "s1", title: "Honours", format: "LINES", countsAs: "EXTRA_ACTIVITIES" as const, items: [item] }] }, extracted, sample.ledgerly.posting, 11);
    expect(unverifiedFacts("An MBA since 2009", backed)).toEqual([]);
    expect(check("An MBA since 2009")).toEqual(["MBA", "2009"]);
  });

  it("flags years the profile doesn't have", () => {
    expect(check("Designing since 2015")).toEqual([]);
    expect(check("Designing since 2009")).toEqual(["2009"]);
  });

  it("takes the profile's facts and the application's as backing too (PRO-14, APP-15)", () => {
    const told = { ...profile, facts: [{ id: "f1", text: "I spent a year at Klarna before design school." }] };
    const claim = "A year at Klarna, and a talk at Config.";
    expect(unverifiedFacts(claim, sourcesFor(profile, extracted, sample.ledgerly.posting, 11))).toEqual(["Klarna", "Config"]);
    expect(unverifiedFacts(claim, sourcesFor(told, extracted, sample.ledgerly.posting, 11))).toEqual(["Config"]);
    expect(unverifiedFacts(claim, guardSources(told, extracted, sample.ledgerly.posting, ["I gave a talk at Config last year."]))).toEqual([]);
  });
});

const requirement = (text: string, skill: string | null = null, kind: "skill" | "years" | "language" | "other" = "skill") => ({
  text,
  kind,
  skill: kind === "language" ? null : skill,
  years: kind === "years" ? Number(/\d+/.exec(text)?.[0] ?? 0) : null,
  language: kind === "language" ? skill : null,
});
const asking = {
  ...extracted,
  requirements: [
    requirement("5+ years of product design", null, "years"),
    requirement("Runs Kubernetes in production", "Kubernetes"),
    requirement("Stakeholder management across teams", "Stakeholder management"),
    requirement("Strong prototyping skills in Figma", "Figma"),
    requirement("Accessibility know-how (WCAG 2.2)", "Accessibility"),
    requirement("Comfortable with IT support tickets", "IT"),
    requirement("Certified Scrum Master", "Scrum"),
  ],
};
const posting = `${sample.ledgerly.posting}\n- Runs Kubernetes in production\n- Stakeholder management across teams\n- Certified Scrum Master`;
const strict = sourcesFor({ ...profile, certifications: [] }, asking, posting, 11);
const facts = (text: string) => checkFacts(text, strict);

describe("the fact guard with the profile as the ground truth", () => {
  it("flags what the posting asks for when the text claims it and the profile doesn't show it", () => {
    expect(facts("Led the migration to Kubernetes at Northwind Logistics.")).toEqual({ unverified: ["Kubernetes"], unsupported: ["Kubernetes"] });
    // Lowercase too: not only capitalised words are claims.
    expect(facts("Led the migration to kubernetes.")).toEqual({ unverified: ["Kubernetes"], unsupported: ["Kubernetes"] });
    expect(facts("Known for strong stakeholder management.").unsupported).toEqual(["Stakeholder management"]);
    // The posting's "certified" doesn't back the candidate's.
    expect(facts("A certified Scrum practitioner.")).toEqual({ unverified: ["certified", "Scrum"], unsupported: ["Scrum"] });
  });

  it("lets through what the profile shows, in the posting's words", () => {
    expect(facts("Prototyped every flow in Figma and built the design system.")).toEqual({ unverified: [], unsupported: [] });
    const told = sourcesFor({ ...profile, facts: [{ id: "f1", text: "I ran stakeholder management for the carrier portal and our K8s clusters." }] }, asking, posting, 11);
    expect(checkFacts("Known for stakeholder management and running Kubernetes.", told)).toEqual({ unverified: [], unsupported: [] });
    // JS in the profile backs the posting's JavaScript.
    const js = sourcesFor({ ...profile, skills: [...profile.skills, { id: "js", name: "JS", group: "" }] }, { ...asking, requirements: [requirement("Modern JavaScript", "JavaScript")] }, posting, 11);
    expect(checkFacts("Built the portal in JavaScript.", js).unverified).toEqual([]);
  });

  it("says nothing when a sentence admits the gap, in English or Spanish", () => {
    expect(facts("I haven't run Kubernetes in production yet, but I pick things up fast.")).toEqual({ unverified: [], unsupported: [] });
    expect(facts("Aún no he trabajado con Kubernetes, pero aprendo rápido.")).toEqual({ unverified: [], unsupported: [] });
    expect(facts("No tengo experiencia directa en gestión de stakeholders.").unsupported).toEqual([]);
  });

  it("matches short terms as written, so everyday words aren't claims", () => {
    expect(facts("I made it work for 4,000+ dispatchers.").unverified).toEqual([]);
    expect(facts("Handled IT support for the studio.").unsupported).toEqual(["IT"]);
  });

  it("still lets the posting's own names and numbers through, but not the numbers it asks for", () => {
    expect(facts("I'd love to help Ledgerly's payments team in Amsterdam, 3 days in office.").unverified).toEqual([]);
    expect(facts("Over 5 years of product design.").unverified).toEqual(["5"]);
    expect(facts("Eleven years of design.").unverified).toEqual([]);
  });

  it("reads the requirements' skills, languages and tool-like words", () => {
    const terms = askedTerms([
      requirement("Experience with AWS, CI/CD and Node.js on B2B tools", "DevOps"),
      requirement("Dutch is a plus", "Dutch", "language"),
      requirement("e.g. good taste", null, "other"),
    ]);
    expect(terms.map((term) => term.term)).toEqual(["DevOps", "AWS", "CI/CD", "Node.js", "B2B", "Dutch"]);
  });

  it("checks a headline's job title against the profile, not the posting", () => {
    expect(guardUnits([{ id: "headline", label: "Headline", text: "Senior Payments Designer" }], strict)[0].unverified).toEqual(["Payments"]);
    expect(guardUnits([{ id: "summary", label: "Summary", text: "Keen on Ledgerly's Payments team." }], strict)[0].unverified).toBeUndefined();
  });

  it("marks what's unsupported on the unit", () => {
    expect(guardUnits([{ id: "experience:e1", label: "Northwind Logistics role", text: "Migrated the portal to Kubernetes" }], strict)[0]).toMatchObject({
      unverified: ["Kubernetes"],
      unsupported: ["Kubernetes"],
    });
  });

  it("takes an email's names and times as context, not as claims (draft-reply)", () => {
    const line = "Tuesday at 10:30 with Priya works for me.";
    expect(unverifiedFacts(line, strict)).toEqual(["Priya", "10", "30"]);
    expect(unverifiedFacts(line, withContext(strict, ["Hi Jane, could you do Tuesday at 10:30 with Priya?"]))).toEqual([]);
  });
});

describe("the fact guard in Spanish", () => {
  const check = (text: string) => unverifiedFacts(text, strict);

  it("knows Spanish number words, months and opening marks", () => {
    expect(check("Diseñé el portal para más de 4.000 transportistas y mentoricé a tres diseñadores.")).toEqual([]);
    expect(check("Lideré un equipo de doce diseñadores.")).toEqual(["doce"]);
    expect(check("¿Por qué Ledgerly? ¡Porque me encanta el diseño! Desde Marzo de 2021 en Northwind Logistics.")).toEqual([]);
    expect(check("Con nueve años de experiencia, como le comenté a la Sra. Doe.")).toEqual([]);
  });

  it("folds accents, and reads Spanish credentials", () => {
    expect(check("Certificada en accesibilidad.")).toEqual(["Certificada"]);
    expect(unverifiedFacts("Certificada en accesibilidad desde 2022.", sources)).toEqual([]);
    expect(unverifiedFacts("Colegiado en el COIT.", sources)).toEqual(["COIT", "Colegiado"]);
    const accented = sourcesFor({ ...profile, facts: [{ id: "f1", text: "Trabajé con Gestión Ágil en Logística Norte." }] }, extracted, "", 11);
    expect(unverifiedFacts("Experta en gestion agil, en Logistica Norte.", accented)).toEqual([]);
  });
});

describe("the facts that limit what's said (Xperia fork)", () => {
  const today = new Date(2026, 8, 28);
  const job = (extra: Partial<typeof profile.experience[number]> = {}) => ({ ...profile.experience[0], id: "j1", role: "Data analyst", company: "ODEC", location: "", descriptor: "", bullets: "Built reports with Python", startYear: 2022, startMonth: 9, endYear: null, endMonth: null, current: true, skillIds: [], ...extra });
  /** Four years of paid work with Python, and these facts. */
  const base = { ...profile, basics: { ...profile.basics, headline: "Data analyst", summary: "" }, languages: [], projects: [], education: [], certifications: [], publications: [], customSections: [], references: [] };
  const withFacts = (facts: string[], skills: string[] = ["Python"], experience = [job()]) =>
    guardSources({ ...base, experience, skills: skills.map((name) => ({ id: name, name, group: "" })), facts: facts.map((text, index) => ({ id: `f${index}`, text })) }, { ...extracted, requirements: [requirement("Kubernetes in production", "Kubernetes")] }, "Kubernetes in production", [], today);

  it("doesn't take what the candidate says they lack as backing, however they say it", () => {
    for (const fact of ["No Kubernetes experience", "I don't have this: Kubernetes", "Never say I know Kubernetes.", "Sin experiencia en Kubernetes"]) {
      expect(checkFacts("Ran Kubernetes clusters.", withFacts([fact])), fact).toEqual({ unverified: ["Kubernetes"], unsupported: ["Kubernetes"] });
      expect(checkFacts("I haven't run Kubernetes yet.", withFacts([fact])), fact).toEqual({ unverified: [], unsupported: [] });
    }
    // What's lacking for the application counts the same, whether or not the posting asks for it.
    const told = guardSources({ ...base, experience: [job()], skills: [], facts: [] }, extracted, "", ["I don't have this: Terraform"], today);
    expect(checkFacts("Deployed with Terraform.", told).unsupported).toEqual(["Terraform"]);
  });

  it("asks for a fact's nuance wherever the text leaves it out, and only there", () => {
    const sources = withFacts(["FastAPI: only in a proof of concept, not in a job."], ["Python", "FastAPI"]);
    expect(checkFacts("Built services with FastAPI at ODEC.", sources)).toEqual({ unverified: [], unsupported: [], qualified: ["FastAPI"] });
    expect(checkFacts("Built a proof of concept with FastAPI.", sources)).toEqual({ unverified: [], unsupported: [] });
    expect(checkFacts("I built a chatbot on my own. It runs on FastAPI.", sources)).not.toHaveProperty("qualified");
    expect(checkFacts("Built reports with Python.", sources)).not.toHaveProperty("qualified");
    // A project's part says it by itself; a role's doesn't.
    const [role, project] = guardUnits([{ id: "experience:j1", label: "ODEC role", text: "Built services with FastAPI" }, { id: "project:p1", label: "Chatbot project", text: "Built its API with FastAPI" }], sources);
    expect(role.unverified).toEqual(["FastAPI"]);
    expect(role).not.toHaveProperty("unsupported");
    expect(project).not.toHaveProperty("unverified");
  });

  it("limits a tool to its personal project only when no job shows it", () => {
    const fact = "Built a home dashboard as a personal project with Jenkins and Python.";
    expect(checkFacts("Automated the builds with Jenkins.", withFacts([fact])).qualified).toEqual(["Jenkins"]);
    expect(checkFacts("Automated reports with Python.", withFacts([fact]))).not.toHaveProperty("qualified");
  });

  it("leaves what the profile shows alone when a fact only lacks part of it, unless it's not to be named", () => {
    const sources = withFacts(["I don't have production experience with Python."]);
    expect(checkFacts("Built reports with Python.", sources)).toEqual({ unverified: [], unsupported: [] });
    expect(checkFacts("Built reports with Python.", withFacts(["Don't mention Python."])).unsupported).toEqual(["Python"]);
    // An employer's name is never what a limit is about.
    expect(checkFacts("Analyst at ODEC.", withFacts(["Don't mention why I left ODEC."]))).toEqual({ unverified: [], unsupported: [] });
  });

  it("backs years of work in general with the profile's, never years of something", () => {
    const sources = withFacts([]);
    expect(sources.years).toBe(4);
    expect(checkFacts("Four years of experience in data.", sources).unverified).toEqual([]);
    expect(checkFacts("4 years of work, the last at ODEC.", sources).unverified).toEqual([]);
    expect(checkFacts("4 years of AI experience.", sources).unverified).toEqual(["AI", "4"]);
    expect(checkFacts("4 years of Python.", sources).unverified).toEqual(["4"]);
    expect(checkFacts("4 años con Kubernetes.", sources).unverified).toEqual(["4", "Kubernetes"]);
    expect(checkFacts("Led 4 teams.", sources).unverified).toEqual(["4"]);
  });

  it("tells what a new version of a text no longer says", () => {
    const sources = withFacts([], ["Python", "SQL"]);
    expect(lostFacts("Cut costs by 30% at ODEC with Python and Airflow.", "At ODEC I cut costs 30% using python and Airflow.", sources)).toEqual([]);
    expect(lostFacts("Cut costs by 30% at ODEC with Python and Airflow.", "Cut costs with SQL.", sources)).toEqual(["ODEC", "Python", "Airflow", "30%"]);
    expect(lostFacts("Ran kubernetes for two teams.", "Ran two teams.", sources)).toEqual(["Kubernetes"]);
    expect(lostFacts("Certified analyst.", "Analyst.", sources)).toEqual(["Certified"]);
  });

  it("finds a name whatever its case or short form", () => {
    expect(mentions("Worked with k8s", "Kubernetes")).toBe(true);
    expect(mentions("It goes well", "Go")).toBe(false);
    expect(mentions("Deployed on GCP", "Google Cloud Platform")).toBe(true);
  });
});

describe("the fact guard on runaway output", () => {
  it("reads text ending in thousands of blank lines quickly", () => {
    const started = performance.now();
    expect(check(`Led the redesign at Northwind Logistics.${"\n".repeat(100_000)}`)).toEqual([]);
    expect(performance.now() - started).toBeLessThan(500);
  });

  it("reads words with a long run of marks inside quickly", () => {
    const started = performance.now();
    expect(factSources([`a${".".repeat(100_000)}b.`]).words.size).toBe(1);
    check(`A${"-".repeat(100_000)}b`);
    expect(performance.now() - started).toBeLessThan(500);
  });
});

describe("guardUnits", () => {
  it("notes what couldn't be backed on each unit, skipping units built from the profile", () => {
    const units = guardUnits(
      [
        { id: "summary", label: "Summary", text: "Led a team of 12 at Google." },
        {
          id: "experience:e1",
          label: "Northwind Logistics role",
          text: "Led the carrier portal redesign",
          unverified: ["old"],
          serves: [{ line: "Led the carrier portal redesign", requirements: ["Portals"] }],
        },
        { id: "skills", label: "Skills", text: "Kubernetes · Figma" },
      ],
      factSources(["Northwind Logistics", "Led the carrier portal redesign", "Figma"]),
    );
    expect(units).toEqual([
      { id: "summary", label: "Summary", text: "Led a team of 12 at Google.", unverified: ["Google", "12"] },
      // Which requirements it serves stays (E30-4).
      { id: "experience:e1", label: "Northwind Logistics role", text: "Led the carrier portal redesign", serves: [{ line: "Led the carrier portal redesign", requirements: ["Portals"] }] },
      { id: "skills", label: "Skills", text: "Kubernetes · Figma" },
    ]);
  });
});

import { describe, expect, it } from "vitest";

import { guardSources } from "@/lib/ai/fact-guard";
import type { Extracted, Unit } from "@/lib/application-data";
import { demoProfile } from "@/lib/demo-profile";
import type { ProfileData } from "@/lib/profile";
import { questionWords } from "@/lib/questions/words";

import { doubtsOf, judgeEdit, safeTextFor, withoutQuote } from "./review-edits";

// (Xperia fork) What the review may change on its own. A made-up analyst who
// is also a developer, whose profile doesn't say so: the repo is public.

const base = demoProfile();
const profile: ProfileData = {
  ...base,
  basics: { ...base.basics, headline: "Data analyst", summary: "Data analyst in retail." },
  skills: ["Python", "SQL", "Docker"].map((name) => ({ id: name, name, group: "" })),
  languages: [], education: [], certifications: [], publications: [], customSections: [], references: [], projects: [],
  experience: [{ ...base.experience[0], id: "j1", role: "Data analyst", company: "Norte Retail", location: "", descriptor: "", bullets: "Led the weekly sales report for 40 shops with Python and SQL\nTrained six colleagues in SQL", skillIds: ["Python", "SQL"], startYear: 2022, startMonth: 1, endYear: null, endMonth: null, current: true }],
  facts: [{ id: "f1", text: "Docker: used in a personal project, not in a job." }, { id: "f2", text: "No Kubernetes experience." }],
};
const extracted: Extracted = {
  title: "Data engineer", company: "Finch", role: "Data engineer", location: null, mode: null, salary: null, deadline: null, asksForReferences: false, language: "English",
  requirements: [{ text: "Angular for internal tools", kind: "skill", skill: "Angular", years: null, language: null }],
};
const sources = guardSources(profile, extracted, "Finch needs a data engineer with Angular.", [], new Date(2026, 0, 15));
const role = (text: string) => ({ id: "experience:j1", label: "Norte Retail role", text });
const paragraph = (text: string) => ({ id: "paragraph:1", label: "Why", text });
const judge = (unit: Unit, text: string, others = "") => judgeEdit({ unit, text, others, sources });

describe("judgeEdit", () => {
  const report = "Led the weekly sales report for 40 shops with Python and SQL";

  it("lets through better order and wording that keeps every fact", () => {
    expect(judge(role(`Trained colleagues in SQL\n${report}`), `${report}\nTrained colleagues in SQL`)).toEqual({ verdict: "apply" });
    expect(judge(paragraph("At Norte Retail I led the weekly sales report, which was for 40 shops, and that was done with Python and SQL."), "At Norte Retail I led the sales report 40 shops read every week, in Python and SQL.")).toEqual({ verdict: "apply" });
    // A cliché or a courtesy is nobody's fact.
    expect(judge(paragraph("I am a passionate team player. I would be delighted to discuss my application with your team at your convenience."), "Shall we talk?")).toEqual({ verdict: "apply" });
  });

  it("never drops a claim the profile doesn't show: it asks", () => {
    const text = "Sí he trabajado en frontend con Angular. También con Python.";
    expect(judge(paragraph(text), "He trabajado con Python.")).toEqual({ verdict: "ask", about: "removed", terms: ["Angular"], quote: "Sí he trabajado en frontend con Angular.", safeText: "He trabajado con Python." });
    // Still said elsewhere changes nothing: without the profile's word, only the user knows.
    expect(judge(paragraph(text), "He trabajado con Python.", "Angular")).toMatchObject({ verdict: "ask", about: "removed" });
    // Nor one without a name code can find.
    expect(judge(role(`${report}\nNegotiated supplier contracts across several warehouses`), report)).toMatchObject({ verdict: "ask", about: "removed", terms: [], quote: "Negotiated supplier contracts across several warehouses" });
  });

  it("never drops a true fact, unless the documents still say it", () => {
    expect(judge(paragraph("I led a report for 40 shops with Python."), "I led a report with Python.")).toEqual({ verdict: "leave" });
    expect(judge(paragraph("I led a report for 40 shops with Python."), "I led a report with Python.", report)).toEqual({ verdict: "apply" });
    expect(judge(role(`${report}\nTrained six colleagues in SQL`), report)).toEqual({ verdict: "leave" });
  });

  it("never takes weight off what they did", () => {
    expect(judge(role(report), "Helped with the weekly sales report for 40 shops with Python and SQL")).toEqual({ verdict: "leave" });
    expect(judge(paragraph("Desarrollé el informe semanal en Python."), "Participé en el informe semanal en Python.")).toEqual({ verdict: "leave" });
  });

  it("never adds a fact: one the profile doesn't show becomes a question, and one against a limit is dropped", () => {
    expect(judge(paragraph("I know Python."), "I know Python and Airflow.")).toEqual({ verdict: "ask", about: "added", terms: ["Airflow"], quote: "I know Python and Airflow.", safeText: "I know Python.", proposed: "I know Python and Airflow." });
    expect(judge(paragraph("I know Python."), "I know Python and ran Kubernetes.")).toEqual({ verdict: "leave" });
  });

  it("puts right what contradicts the user's own facts, with the words that takes", () => {
    expect(judge(role("Deployed the sales report with Docker"), "Deployed the sales report")).toEqual({ verdict: "apply" });
    expect(judge(paragraph("I deployed the report with Docker."), "I deployed the report, and learned Docker in a personal project.")).toEqual({ verdict: "apply" });
    expect(judge(paragraph("I ran the report on Kubernetes."), "I ran the report.")).toEqual({ verdict: "apply" });
  });
});

describe("safeTextFor", () => {
  const unit = paragraph("I work in Python. I built tools in Angular for 3 teams. I live nearby.");
  const safe = (proposed: string, of: Unit = unit, quote = "built tools in Angular") => safeTextFor({ unit: of, quote, proposed, sources, profile });

  it("takes the review's text when only the claim comes out", () => {
    expect(safe("I work in Python, and I live nearby.")).toBe("I work in Python, and I live nearby.");
  });

  it("takes out the claim's own sentence when the review's text does more than that", () => {
    const cut = "I work in Python. I live nearby.";
    expect(safe("I live nearby.")).toBe(cut);
    expect(safe("I work in Python and Airflow. I live nearby.")).toBe(cut);
    expect(safe(unit.text)).toBe(cut);
    expect(safe("")).toBe(cut);
  });

  it("goes back to the profile's words when nothing else is left, or gives none", () => {
    expect(safe("", role("Built tools in Angular"))).toBe(profile.experience[0].bullets);
    expect(safe("", paragraph("I built tools in Angular."))).toBeNull();
  });

  it("leaves the rest of the part as it was laid out", () => {
    expect(withoutQuote("paragraph:1", "One here. Two there.\n\nThree now.", "two there")).toBe("One here.\n\nThree now.");
    expect(withoutQuote("experience:j1", "One\nTwo", "two")).toBe("One");
    expect(withoutQuote("experience:j1", "One\nTwo", "three")).toBeNull();
  });
});

describe("doubtsOf", () => {
  const doubts = (resume: Unit[], over: Partial<Parameters<typeof doubtsOf>[0]> = {}) => doubtsOf({ documents: [{ document: "RESUME", units: resume }], confirm: [], held: [], sources, profile, words: questionWords("Spanish"), ...over });

  it("asks about what neither the review nor an edit settled, in the user's language", () => {
    const found = doubts([role("Built tools in Angular\nCut costs by 35%\nShipped it with Docker\nWorked with Python"), { id: "skills", label: "Skills", text: "Angular" }]);
    expect(found.map(({ quote, question, why }) => [quote, question, why])).toEqual([
      ["Built tools in Angular", "¿Es así? «Built tools in Angular»", "Tu perfil no lo menciona: Angular."],
      ["Cut costs by 35%", "¿Es así? «Cut costs by 35%»", "Tu perfil no lo menciona: 35%."],
      ["Shipped it with Docker", "¿Es así? «Shipped it with Docker»", "Le dijiste a Dossier «Docker: used in a personal project, not in a job.», y el texto no lo dice."],
    ]);
    expect(found[0].safeText).toBe("Cut costs by 35%\nShipped it with Docker\nWorked with Python");
  });

  it("leaves other names to the review, and asks each thing once", () => {
    const unit = role("Built tools in Angular at Norte Retail with Pandas");
    const confirm = [{ document: "RESUME" as const, unitId: unit.id, quote: "tools in Angular", question: "¿Con Angular?", why: "No consta.", safeText: "" }];
    const held = [{ document: "RESUME" as const, unitId: unit.id, verdict: { verdict: "ask" as const, about: "removed" as const, terms: ["Angular"], quote: unit.text, safeText: "x" } }];
    expect(doubts([unit], { confirm, held }).map((doubt) => doubt.question)).toEqual(["¿Con Angular?"]);
    expect(doubts([role("Worked with Pandas and Polars")])).toEqual([]);
  });

  it("asks about a fact an edit would have added without touching the part", () => {
    const unit = role("Worked with Python");
    const held = [{ document: "RESUME" as const, unitId: unit.id, verdict: { verdict: "ask" as const, about: "added" as const, terms: ["Airflow"], quote: "Worked with Python and Airflow", safeText: unit.text } }];
    expect(doubts([unit], { held, words: questionWords("English") })).toEqual([
      { document: "RESUME", unitId: unit.id, quote: "Worked with Python and Airflow", question: "The review would write this. Is it right? “Worked with Python and Airflow”", why: expect.stringContaining("Airflow"), safeText: unit.text },
    ]);
  });

  it("never asks more than ten", () => {
    expect(doubts([role(Array.from({ length: 14 }, (_, index) => `Cut costs by ${index + 51}%`).join("\n"))])).toHaveLength(10);
  });
});

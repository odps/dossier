import { describe, expect, it } from "vitest";

import { hasNuance, isOutright, isUnmentionable, splitFacts, type FactLimit } from "./fact-limits";

// (Xperia fork) Telling the facts that limit what may be claimed from the
// ones that back it, in English and Spanish. Fictional facts: the repo is public.

const skills = ["Python", "FastAPI", "Docker", "Go", "SQL"];
const limitsOf = (...texts: string[]) => splitFacts(texts, skills).limits;
const only = (text: string): FactLimit => {
  const { facts, limits } = splitFacts([text], skills);
  expect(limits).toHaveLength(1);
  expect(facts).toEqual([]);
  return limits[0];
};

describe("splitFacts", () => {
  it.each([
    ["No Kubernetes experience", ["Kubernetes"]],
    ["I have no professional experience with Kubernetes.", ["Kubernetes"]],
    ["I've never used Terraform.", ["Terraform"]],
    ["I haven't worked with Power BI yet", ["Power BI"]],
    ["Never claim I'm Senior.", ["Senior"]],
    ["Do not say \"expert\" about me.", ["expert"]],
    ["I don't have this: Kubernetes", ["Kubernetes"]],
    ["I don't have this: Experience with Kubernetes and Terraform", ["Kubernetes", "Terraform"]],
    ["I don't have this: Stakeholder management", ["Stakeholder management"]],
    ["Sin experiencia en Kubernetes.", ["Kubernetes"]],
    ["No tengo experiencia con Terraform", ["Terraform"]],
    ["No digas que soy Senior.", ["Senior"]],
    ["No nombrar a Kubernetes en el CV.", ["Kubernetes"]],
    ["Nunca he trabajado con Terraform.", ["Terraform"]],
    ["No sé Docker", ["Docker"]],
    ["Kubernetes: no experience with it", ["Kubernetes"]],
  ])("takes “%s” as never to be claimed", (text, terms) => {
    expect(only(text)).toEqual({ kind: "never", sentence: text, terms });
  });

  it.each([
    ["FastAPI only in a proof of concept", ["FastAPI"]],
    ["Docker: used in a personal project, not in a job.", ["Docker"]],
    ["Docker: used in a personal project with Python, not in a job.", ["Docker"]],
    ["Docker, Helm and Jenkins: only in a proof of concept, not in a job.", ["Docker", "Helm", "Jenkins"]],
    ["Jenkins solo en un proyecto personal", ["Jenkins"]],
    ["FastAPI solo en una POC.", ["FastAPI"]],
    ["He usado Docker, pero solo en pruebas de concepto.", ["Docker"]],
    ["Used Jenkins in a side project of mine.", ["Jenkins"]],
    ["Angular: en proyectos propios, no en un empleo", ["Angular"]],
    ["I've used Docker, but not in a job", ["Docker"]],
    ["Docker: solo lo he tocado en un curso.", ["Docker"]],
    ["I've only used Docker in a course.", ["Docker"]],
    ["AWS: nivel básico, sin experiencia en producción.", ["AWS"]],
  ])("takes “%s” as true with its nuance", (text, terms) => {
    expect(only(text)).toEqual({ kind: "qualified", sentence: text, terms });
  });

  it("leaves ordinary facts alone, as they were written", () => {
    const facts = [
      "I can start at short notice, and I'd move anywhere in the Netherlands for the right team.",
      "I don't have a driving licence.",
      "No tengo coche.",
      "No tengo problema en usar Docker a diario.",
      "I don't have a problem with Go on call.",
      "I'm the only Python developer in my team.",
      "Solo puedo incorporarme a partir de enero.",
      "I've worked only with Python for the last three years.",
      "No solo tengo experiencia en Python: también en SQL.",
      "I never say no to a challenge.",
      "Docker: used in a job. Compose files for every service.",
      "Led the migration to FastAPI, live in production.",
      "Máster en IA, con Python y SQL.",
      "He usado Java con Spring Boot y Angular en un empleo, en clase y en proyectos propios.",
      "Docker: used daily in a job and in personal projects.",
      "I have no doubt my experience with Kubernetes will help.",
      "No me falta experiencia con Kubernetes.",
      "There's no better experience than shipping Terraform changes.",
    ];
    expect(splitFacts(facts, skills)).toEqual({ facts, limits: [] });
  });

  it("doesn't limit what was used at one of their employers too", () => {
    const fact = "Java y Angular en Norte Retail, en clase y en proyectos propios.";
    expect(splitFacts([fact], skills, ["Norte Retail", ""])).toEqual({ facts: [fact], limits: [] });
    expect(splitFacts([fact], skills).limits).toHaveLength(1);
  });

  it("splits a fact that says both, sentence by sentence and at its “but”", () => {
    expect(splitFacts(["Python in production for two years. Docker only in a proof of concept."], skills)).toEqual({
      facts: ["Python in production for two years."],
      limits: [{ kind: "qualified", sentence: "Docker only in a proof of concept.", terms: ["Docker"] }],
    });
    expect(splitFacts(["No Kubernetes experience, but Docker at work every day"], skills)).toEqual({
      facts: ["Docker at work every day"],
      limits: [{ kind: "never", sentence: "No Kubernetes experience", terms: ["Kubernetes"] }],
    });
    expect(splitFacts(["I don't have a degree but I have five years of Python."], skills)).toEqual({ facts: ["I don't have a degree but I have five years of Python."], limits: [] });
  });

  it("gives a nuance on its own to the sentence before", () => {
    expect(splitFacts(["Built an API with FastAPI. Only in a proof of concept."], skills)).toEqual({
      facts: [],
      limits: [{ kind: "qualified", sentence: "Built an API with FastAPI. Only in a proof of concept.", terms: ["FastAPI"] }],
    });
  });

  it("keeps an order without a name as a limit, so it's obeyed and backs nothing", () => {
    expect(limitsOf("Never say I managed people.")).toEqual([{ kind: "never", sentence: "Never say I managed people.", terms: [] }]);
  });

  it("takes data as it is, not as sentences", () => {
    const data = '{"workPermit":"No experience with visas; never claim Kubernetes"}';
    expect(splitFacts([data], skills)).toEqual({ facts: [data], limits: [] });
  });

  it("knows how firm a limit is, and what counts as its nuance in a text", () => {
    expect(isOutright(only("Docker only in a proof of concept"))).toBe(true);
    expect(isOutright(only("Used Jenkins in a side project of mine."))).toBe(false);
    expect(isUnmentionable(only("Don't mention Kubernetes"))).toBe(true);
    expect(isUnmentionable(only("No Kubernetes experience"))).toBe(false);
    expect(hasNuance("Monté una prueba de concepto con Docker")).toBe(true);
    expect(hasNuance("Deployed with Docker at Northwind")).toBe(false);
  });
});

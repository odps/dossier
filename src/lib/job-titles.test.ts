import { describe, expect, it } from "vitest";

import { similarTitles } from "./job-titles";

describe("similar job titles (Xperia fork)", () => {
  it.each([
    ["AI Engineer", "Desarrollador de IA"],
    ["Machine Learning Engineer", "Ingeniero/a de Inteligencia Artificial"],
    ["Data Engineer", "Analista de datos"],
    ["Full-stack Developer", "Programador web"],
    ["Back end engineer", "Software Developer"],
    ["Product Designer", "Senior Product Manager"],
    // A kind of job on its own still tells when it's all both say.
    ["Profesor", "Teacher"],
  ])("%s and %s", (a, b) => {
    expect(similarTitles(a, b)).toBe(true);
    expect(similarTitles(b, a)).toBe(true);
  });

  it.each([
    ["AI Engineer", "Sales Engineer"],
    ["Data Analyst", "Analista financiero"],
    ["Senior Data Engineer", "Senior Waiter"],
    ["Responsable de datos", "Camarero de sala"],
    ["AI Engineer", ""],
  ])("not %s and %s", (a, b) => {
    expect(similarTitles(a, b)).toBe(false);
  });
});

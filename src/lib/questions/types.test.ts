import { describe, expect, it } from "vitest";

import { guardSources, checkFacts } from "@/lib/ai/fact-guard";
import { splitFacts } from "@/lib/ai/fact-limits";
import { demoProfile } from "@/lib/demo-profile";

import { skillFactText } from "./types";
import { questionWords } from "./words";

// (Xperia fork) What an answer about a skill is remembered as has to read
// back, in code, as the limit the user gave it.

describe("skillFactText", () => {
  it("says where it was used, with the user's own detail, in words that keep the limit", () => {
    const cases = [
      ["job", "Docker: used in a job.", null],
      ["personal", "Docker: used in a personal project, not in a job.", "qualified"],
      ["poc", "Docker: only in a proof of concept, not in a job.", "qualified"],
      ["none", "No experience with Docker.", "never"],
    ] as const;
    for (const [level, start, kind] of cases) {
      const text = skillFactText(" Docker ", level, "  Two services\nwith Compose ");
      expect(text).toBe(`${start} Two services with Compose.`);
      const { facts, limits } = splitFacts([text], []);
      expect(limits).toEqual(kind ? [{ kind, sentence: start, terms: ["Docker"] }] : []);
      expect(facts).toEqual([kind ? "Two services with Compose." : text]);
      expect(skillFactText("Docker", level, "")).toBe(start);
    }
  });

  it("is what the fact guard then holds the documents to", () => {
    const check = (level: "job" | "poc" | "none") => checkFacts("Ran services in Docker.", guardSources({ ...demoProfile(), facts: [{ id: "f", text: skillFactText("Docker", level, "") }] }, null, ""));
    expect(check("job")).toEqual({ unverified: [], unsupported: [] });
    expect(check("poc").qualified).toEqual(["Docker"]);
    expect(check("none").unsupported).toEqual(["Docker"]);
  });

  it("fits in a fact", () => {
    expect(skillFactText("Docker", "job", "x".repeat(2000)).length).toBeLessThanOrEqual(1000);
  });
});

describe("questionWords", () => {
  it("speaks the user's language: Spanish, or English for any other", () => {
    expect(questionWords("Spanish").skill("Docker")).toBe("¿Tienes experiencia con Docker?");
    expect(questionWords("Español (España)").skillWhy(4, ["Ledgerly"])).toContain("Lo piden 4 ofertas (Ledgerly) y tu perfil no lo menciona");
    expect(questionWords("English").skillWhy(3, [])).toContain("3 postings ask for it, and your profile doesn't mention it");
    expect(questionWords("French").skill("Docker")).toBe("Do you have experience with Docker?");
  });
});

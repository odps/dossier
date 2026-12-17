import { describe, expect, it } from "vitest";

import type { Unit } from "@/lib/application-data";

import { checkStyle } from "./style-check";

// (Xperia fork) What code can find in the documents' style. Fictional texts.

const unit = (id: string, text: string): Unit => ({ id, label: id, text });
const filler = (words: number) => Array.from({ length: words }, (_, index) => `word${index}`).join(" ");
const resume = [unit("summary", "Data analyst who turns messy sources into reports people use."), unit("experience:e1", "Built the weekly sales report for forty shops across the region\nCut its run time in half")];
const rules = (letter: Unit[], own: Unit[] = resume) => checkStyle(own, letter).map(({ document, unitId, rule }) => [document, unitId, rule]);

describe("checkStyle", () => {
  it("finds nothing in documents that read well", () => {
    expect(checkStyle(resume, [unit("greeting", "Dear team,"), unit("paragraph:1", filler(120)), unit("paragraph:2", filler(130)), unit("sign-off", "Kind regards,")])).toEqual([]);
    // Without a letter there's no letter to be short.
    expect(checkStyle(resume, [])).toEqual([]);
  });

  it("says when a letter of 460 words repeats the resume's bullets", () => {
    const letter = [unit("paragraph:1", filler(150)), unit("paragraph:2", `${filler(299)} I built the weekly sales report for forty shops across the region.`)];
    expect(rules(letter)).toEqual([
      ["COVER_LETTER", "paragraph:2", "length"],
      ["COVER_LETTER", "paragraph:2", "repeats-resume"],
    ]);
    expect(checkStyle(resume, letter).map((finding) => finding.detail)).toEqual(["The letter has 461 words; 200 to 300 is usual.", "“built the weekly sales report for…” is in the resume too."]);
  });

  it("says when a letter is hardly one", () => {
    expect(rules([unit("paragraph:1", "I'd love to join.")])).toEqual([["COVER_LETTER", "paragraph:1", "length"]]);
  });

  it("finds clichés in any gender, em-dashes, long bullets and empty parts", () => {
    const own = [unit("summary", "Analista apasionada y proactiva — con ganas."), unit("experience:e1", `Short one\n${"very ".repeat(50)}long`), unit("project:p1", "  "), unit("education:d1", ""), unit("skills", "Dynamic · Leverage")];
    expect(rules([], own)).toEqual([
      ["RESUME", "summary", "cliche"],
      ["RESUME", "summary", "cliche"],
      ["RESUME", "summary", "em-dash"],
      ["RESUME", "experience:e1", "length"],
      ["RESUME", "project:p1", "empty"],
    ]);
  });

  it("leaves what's the candidate's own word for word", () => {
    expect(checkStyle([unit("publication:u1", "Dynamic pricing — a study"), unit("custom-line:c1", "Team player award")], [])).toEqual([]);
  });

  it("finds a Spanish letter that mixes tú and usted, and names the odd one out", () => {
    const formal = `Le escribo por la oferta de su empresa. ${filler(100)}`;
    expect(rules([unit("paragraph:1", formal), unit("paragraph:2", `${filler(100)} Quedo a su disposición.`), unit("paragraph:3", "Me encantaría conocerte y contarte cómo trabajo con vuestro equipo.")])).toEqual([["COVER_LETTER", "paragraph:3", "address"]]);
    expect(rules([unit("paragraph:1", formal), unit("paragraph:2", `${filler(100)} I know your OS well.`)])).toEqual([]);
  });
});

import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { fitFromAnswers, type FitExtra } from "@/lib/fit";
import type { FactorAnswers } from "@/lib/scoring/factors";

vi.mock("@/lib/scoring/gap-actions", () => ({ answerGap: vi.fn() }));

import { FitDetails } from "./fit-details";

const answers: FactorAnswers = {
  requirements: [
    { text: "Kubernetes", mustHave: true, covered: false, evidence: null },
    ...["Figma", "Design systems", "Research", "Prototyping", "Workshops", "B2B", "Payments", "SQL", "Mentoring"].map((text) => ({ text, mustHave: true, covered: true, evidence: null })),
  ],
  work: { value: 1, reason: "You've designed payments tools at Northwind." },
  extra: { value: 1, reason: "Your design system project." },
  education: { value: 1, reason: "Your degree meets it." },
  seniority: { fit: "fits", reason: "Senior, as your levels say." },
  location: { fit: "fits", reason: "Amsterdam is within 50 km." },
  thin: false,
};
const fit = fitFromAnswers(answers);

describe("FitDetails (E25-6, E32-2)", () => {
  it("shows the requirements covered and each part of the fit as a reason, never a number out of 100", () => {
    const { container } = render(<FitDetails fit={fit} note="Scored against Design" />);
    expect(screen.getByRole("img", { name: "9 of 10 requirements covered" })).toBeInTheDocument();
    // (Xperia fork) With its odds out of ten, and the words for them.
    expect(screen.getByText("9/10 · Strong fit")).toBeInTheDocument();
    expect(screen.getByText(/^9 of 10 requirements covered · Scored against Design$/)).toBeInTheDocument();
    expect(screen.getAllByRole("listitem").map((line) => line.textContent)).toEqual([
      "✓In favour: Requirements: You show 9 of 10 must-haves.",
      "✓In favour: Work experience: You've designed payments tools at Northwind.",
      "✓In favour: Seniority: Senior, as your levels say.",
      "✓In favour: Location: Amsterdam is within 50 km.",
      "✓In favour: Education: Your degree meets it.",
      "✓In favour: Extra activities: Your design system project.",
      // (Xperia fork) Not something the user lacks, only something the profile doesn't say.
      "Kubernetes",
    ]);
    expect(container.textContent).not.toMatch(/of 100|69/);
  });

  it("shows the reasons of a score without a breakdown, without their points, and says when it's an older one", () => {
    render(<FitDetails fit={{ score: 72, reasons: ["Requirements 30/35: Knows Figma."], redFlags: ["Capped at 69: Dutch is required."], breakdown: null }} older />);
    expect(screen.getAllByRole("listitem").map((line) => line.textContent)).toEqual(["✓In favour: Requirements: Knows Figma.", "–Against: Dutch is required."]);
    expect(screen.getByText("The posting lists none to check")).toBeInTheDocument();
    expect(screen.getByText(/An older score/)).toBeInTheDocument();
  });

  describe("with what the odds need (Xperia fork)", () => {
    const context = { seniority: "fits", location: "fits", thin: false, relevantMonths: 17, relevantGuessed: false, paidMonths: 60 } as const;
    const shown = (over: Partial<FactorAnswers> = {}, extra: FitExtra = {}) => render(<FitDetails fit={fitFromAnswers({ ...answers, ...over }, { extra: { context, ...extra } })} />).container;
    const lines = () => screen.getAllByRole("listitem").map((line) => line.textContent);

    it("says the verdict and what holds the odds down, then what to know before anything else", () => {
      shown(
        { seniority: { fit: "above", reason: "A step up." }, salary: { fit: "below", reason: "It pays less." } },
        { context: { ...context, seniority: "above" }, verdict: "Encajas, pero piden más nivel.", verified: true, warnings: [{ code: "salary-below", text: "It pays up to €30,000 a year; you expect at least €35,000.", quote: "30.000 €" }, { code: "agency", text: "The posting doesn't name the employer." }] },
      );
      expect(screen.getByText("5/10 · Partial fit")).toBeInTheDocument();
      expect(screen.getByText("Encajas, pero piden más nivel.")).toBeInTheDocument();
      expect(screen.getByText("Held down by: The role is a step above the levels this profile is for.")).toBeInTheDocument();
      expect(lines().slice(0, 3)).toEqual(["–Against: It pays up to €30,000 a year; you expect at least €35,000. “30.000 €”", "–Against: The posting doesn't name the employer.", "✓In favour: Requirements: You show 9 of 10 must-haves."]);
      expect(lines()).toContain("–Against: Seniority: A step up.");
      // The pay is said once.
      expect(screen.queryByText(/^Salary:/)).not.toBeInTheDocument();
      expect(screen.queryByText(/double-checked|estimated/)).not.toBeInTheDocument();
    });

    it("tells years too short from what the profile doesn't mention, which can be answered there", () => {
      shown({
        requirements: [
          ...answers.requirements.slice(1),
          { text: "5+ years in design", mustHave: true, covered: false, evidence: "17 months of relevant work (asks for 5 years)" },
          { text: "Docker in production", mustHave: true, covered: false, evidence: null, skill: "Docker" },
          { text: "Fluent Dutch", mustHave: true, covered: false, evidence: null, skill: "Dutch" },
          { text: "Terraform", mustHave: false, covered: false, evidence: null, skill: "Terraform" },
        ],
      });
      expect(screen.getByText("Years: “5+ years in design”. You show 17 months of relevant work (asks for 5 years).")).toBeInTheDocument();
      const gaps = screen.getByRole("region", { name: "Not in your profile" });
      expect(within(gaps).getAllByRole("listitem").map((gap) => gap.textContent)).toEqual(["Docker in productionAnswer", "Fluent Dutch"]);
      expect(within(gaps).getByRole("button", { name: "Answer about Docker" })).toBeInTheDocument();
    });

    it("gives the months of relevant work for a years line the AI found nothing for, and says when they're enough", () => {
      shown({ requirements: [...answers.requirements.slice(1), { text: "5+ years of product design", mustHave: true, covered: false, evidence: null }] }, { context: { ...context, relevantMonths: 136 } });
      expect(screen.getByText("Years: “5+ years of product design”. You show 11.3 years of relevant work: enough years, but your profile doesn't show the rest of it.")).toBeInTheDocument();
      shown({ requirements: [...answers.requirements.slice(1), { text: "3+ years with Kafka", mustHave: true, covered: false, evidence: null }] });
      expect(screen.getByText("Years: “3+ years with Kafka”. You show 17 months of relevant work.")).toBeInTheDocument();
    });

    it("says when the years are a guess, when nothing looked twice, and what the second look changed", () => {
      shown({}, { context: { ...context, relevantGuessed: true }, verified: false });
      expect(screen.getByText("Years estimated from your job titles · Not double-checked.")).toBeInTheDocument();
      shown({}, { verified: true, lowered: [{ text: "SQL", from: "covered", to: "missing", why: "No aparece." }] });
      expect(screen.getByText("1 requirement counted for less on a second look")).toBeInTheDocument();
      expect(screen.getByText("SQL", { selector: "details span" }).closest("li")).toHaveTextContent("SQL: not shown. No aparece.");
    });

    it("says that a score from before has odds without its level and years", () => {
      render(<FitDetails fit={fit} />);
      expect(screen.getByText(/^Scored before its level and years counted/)).toBeInTheDocument();
    });

    it("shows no odds for a posting too thin to judge", () => {
      const container = shown({ thin: true }, { context: { ...context, thin: true } });
      expect(container.textContent).not.toMatch(/\d\/10 ·|Not in your profile/);
      expect(lines().at(-1)).toContain("The posting says too little to judge.");
    });
  });
});

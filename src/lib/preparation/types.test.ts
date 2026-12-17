import { describe, expect, it } from "vitest";

import { answerRef } from "@/lib/form-filler/prepared";
import type { ScannedField } from "@/lib/form-filler/types";

import { preparedAnswerSchema, reviewSchema, type PreparedAnswer, type Review } from "./types";

// (Xperia fork) What an application made ready keeps, as JSON inside its
// encrypted columns.

const stored = (value: unknown) => JSON.parse(JSON.stringify(value)) as unknown;

describe("what a preparation keeps", () => {
  it("reads a review back as it was stored, and refuses one that's too long to be one", () => {
    const review: Review = {
      at: "2026-12-18T10:00:00.000Z",
      textsHash: "abc",
      summary: "Dos frases más concretas.",
      changed: 2,
      hardQuestions: [{ question: "¿Has usado Kubernetes en producción?", why: "Lo pide la oferta.", answer: "No, solo Docker.", honestGap: true }],
      missed: [{ quote: "Built a RAG assistant", suggestion: "Say it in the summary.", unitId: null }],
    };
    expect(reviewSchema.parse(stored(review))).toEqual(review);
    expect(reviewSchema.safeParse({ ...review, summary: "x".repeat(601) }).success).toBe(false);
    expect(reviewSchema.safeParse({ ...review, missed: Array(4).fill(review.missed[0]) }).success).toBe(false);
  });

  it("names a field the same however its form writes its label and options", () => {
    const field: ScannedField = {
      id: "f3",
      kind: "select",
      label: "¿Nivel de inglés? *",
      name: "q3",
      htmlId: "q3",
      placeholder: "",
      autocomplete: "",
      description: "",
      section: "",
      options: ["Básico", "Avanzado"],
      required: true,
      multiple: false,
      hasValue: false,
      maxLength: null,
      accept: "",
    };
    const ref = answerRef(field);
    expect(ref).toEqual({ name: "q3", htmlId: "q3", label: "nivel de ingles", kind: "select", options: "basico|avanzado" });
    expect(answerRef({ ...field, id: "f9", label: "Nivel de inglés", options: ["BÁSICO", "avanzado"] })).toEqual(ref);
    expect(answerRef({ ...field, options: ["Básico", "Nativo"] })).not.toEqual(ref);
    expect(answerRef({ ...field, label: "Years with C#" }).label).not.toBe(answerRef({ ...field, label: "Years with C" }).label);

    const answer: PreparedAnswer = { ref, value: "Avanzado", by: "profile", review: true, required: true, evidence: "English (C1)", missing: "", questionKey: null };
    expect(preparedAnswerSchema.parse(stored(answer))).toEqual(answer);
    expect(preparedAnswerSchema.safeParse({ ...answer, by: "someone" }).success).toBe(false);
  });
});

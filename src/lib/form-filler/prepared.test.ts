import { describe, expect, it } from "vitest";

import type { PreparedAnswer } from "@/lib/preparation/types";

import { ANSWERS } from "./forms.test-data";
import { planFill } from "./match";
import { answerRef, mergePrepared } from "./prepared";
import type { FieldKind, ScannedField } from "./types";
import { rowValue } from "./window";

// (Xperia fork) The prepared answers on the form the page really has.

const field = (id: string, label: string, kind: FieldKind, overrides: Partial<ScannedField> = {}): ScannedField => ({ id, kind, label, name: "", htmlId: "", placeholder: "", autocomplete: "", description: "", section: "", options: [], required: true, multiple: false, hasValue: false, maxLength: null, accept: "", ...overrides });
const answer = (of: ScannedField, value: string, changes: Partial<PreparedAnswer> = {}): PreparedAnswer => ({ ref: answerRef(of), value, by: "user", review: false, required: of.required, evidence: "", missing: "", questionKey: null, ...changes });

/** The value each field ends with, as the window would send it. */
function merged(fields: ScannedField[], prepared: PreparedAnswer[]) {
  const { plan, edits, unmatched } = mergePrepared(fields, planFill(fields, ANSWERS, "en"), prepared);
  return { values: plan.map((row) => rowValue(row, edits[row.id])), edits, unmatched, plan };
}

const WHY = field("f0", "Why this role?", "textarea", { name: "question_1", htmlId: "question_1" });
const LEVEL = field("f1", "How much have you worked with dbt?", "select", { name: "question_2", htmlId: "question_2", options: ["Never", "Some", "Daily"] });

describe("mergePrepared", () => {
  it("puts the user's and the AI's answers in as edits, the AI's still to check", () => {
    const { values, edits, unmatched } = merged([WHY, LEVEL], [answer(WHY, "Because.", { by: "ai", review: true }), answer(LEVEL, "Some")]);
    expect(edits).toEqual({ f0: { value: "Because.", by: "ai" }, f1: { value: "Some", by: "user" } });
    expect(values).toEqual([{ value: "Because.", values: undefined, review: true }, { value: "Some", values: undefined, review: false }]);
    expect(unmatched).toBe(0);
  });

  it("brings an AI draft's note to the form, as the queue showed it, and nobody else's", () => {
    const check = "Check it's true before sending: Dossier couldn't find what it rests on in your profile.";
    const { notes } = mergePrepared(
      [WHY, LEVEL],
      planFill([WHY, LEVEL], ANSWERS, "en"),
      [answer(WHY, "I led the Angular front end.", { by: "ai", review: true, missing: check }), answer(LEVEL, "Some", { missing: "Not this one." })],
    );
    expect(notes).toEqual({ f0: check });
  });

  it("finds a field by its exact words when its page gives it no id, and by its id when a list became a combobox", () => {
    expect(merged([{ ...WHY, name: "", htmlId: "r4nd0m" }], [answer(WHY, "Because.")])).toMatchObject({ edits: { f0: { value: "Because." } }, unmatched: 0 });
    expect(merged([{ ...LEVEL, kind: "combobox", options: [] }], [answer(LEVEL, "Some")])).toMatchObject({ edits: { f1: { value: "Some" } }, unmatched: 0 });
  });

  it("marks one to look at when its words changed, and drops it when its options no longer have it", () => {
    const reworded = merged([{ ...WHY, label: "Why should we hire you?" }], [answer(WHY, "Because.")]);
    expect(reworded.values).toEqual([{ value: "Because.", values: undefined, review: true }]);
    expect(reworded.unmatched).toBe(1);

    const added = merged([{ ...LEVEL, options: ["Never", "Some", "Daily", "Expert"] }], [answer(LEVEL, "Some")]);
    expect(added.values[0]).toMatchObject({ value: "Some", review: true });
    expect(added.unmatched).toBe(1);

    const gone = merged([{ ...LEVEL, options: ["0-1", "2-3"] }], [answer(LEVEL, "Some")]);
    expect(gone.values).toEqual([null]);
    expect(gone.unmatched).toBe(1);
  });

  it("never puts an answer where the words are only alike, nor in one of two equal fields", () => {
    expect(merged([{ ...WHY, name: "other", htmlId: "other", label: "Why this role now?" }], [answer(WHY, "Because.")])).toMatchObject({ edits: {}, unmatched: 1 });
    const twice = [{ ...WHY, name: "a", htmlId: "a" }, { ...WHY, id: "f9", name: "b", htmlId: "b" }];
    expect(merged(twice, [answer({ ...WHY, name: "", htmlId: "" }, "Because.")])).toMatchObject({ edits: {}, unmatched: 1 });
  });

  it("never touches consent, sensitive and diversity questions, files, or what the page already has", () => {
    const consent = field("f0", "I agree to the privacy policy", "checkbox", { name: "gdpr" });
    const religion = field("f1", "Religion", "text", { name: "religion" });
    const gender = field("f2", "Gender", "select", { name: "gender", options: ["Male", "Female"] });
    const resume = field("f3", "Resume", "file", { name: "resume" });
    const filled = { ...WHY, id: "f4", hasValue: true };
    const { values, edits } = merged([consent, religion, gender, resume, filled], [answer(consent, "true"), answer(religion, "x"), answer(gender, "Female"), answer(resume, "x"), answer(filled, "Because.")]);
    expect(edits).toEqual({});
    expect(values.slice(0, 3)).toEqual([null, null, null]);
    expect(values[4]).toBeNull();
  });

  it("keeps the profile's value of today over the one prepared before, to look at when they differ", () => {
    const email = field("f0", "Email", "email", { name: "email" });
    expect(merged([email], [answer(email, "ada@example.com", { by: "profile" })])).toMatchObject({ values: [{ value: "ada@example.com", review: false }], unmatched: 0 });
    expect(merged([email], [answer(email, "old@example.com", { by: "profile" })])).toMatchObject({ values: [{ value: "ada@example.com", review: true }], unmatched: 1 });
  });

  it("brings what the user said before as something to check, and several ticks as they are on the page", () => {
    const tools = field("f1", "Tools you use", "checkboxes", { name: "tools[]", options: ["Airflow", "dbt", "Spark"], multiple: true });
    const { values } = merged([WHY, tools], [answer(WHY, "Because.", { by: "saved", review: true }), answer(tools, "airflow, spark", { values: ["airflow", "Spark"] })]);
    expect(values).toEqual([{ value: "Because.", values: undefined, review: true }, { value: "Airflow, Spark", values: ["Airflow", "Spark"], review: false }]);
  });

  it("counts only the required ones that found no field", () => {
    expect(merged([], [answer(WHY, "x"), answer({ ...LEVEL, required: false }, "Some"), answer(LEVEL, "")]).unmatched).toBe(1);
  });
});

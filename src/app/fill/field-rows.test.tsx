import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { PlannedField } from "@/lib/form-filler/match";
import type { ScannedField } from "@/lib/form-filler/types";

import { FieldRows } from "./field-rows";

// (Xperia fork) What /fill says under a question the AI was asked about.

vi.mock("@/lib/copy-text", () => ({ copyText: vi.fn(async () => true) }));

const field = (id: string, label: string): ScannedField => ({
  id,
  kind: "textarea",
  label,
  name: id,
  htmlId: id,
  placeholder: "",
  autocomplete: "",
  description: "",
  section: "",
  options: [],
  required: true,
  multiple: false,
  hasValue: false,
  maxLength: null,
  accept: "",
});
const planned = (id: string): PlannedField => ({ id, classification: { type: "question" }, status: "empty", why: "", value: "", source: null, draftable: true });

const show = (edits: Parameters<typeof FieldRows>[0]["edits"]) =>
  render(
    <FieldRows
      fields={[field("f1", "Why us?"), field("f2", "Notice period")]}
      plan={[planned("f1"), planned("f2")]}
      edits={edits}
      missing={{ f1: "Dossier couldn't find what this rests on in your profile: check it's true before sending.", f2: "Your profile doesn't say." }}
      attach={{ resume: false, letter: false }}
      hasFile={{ resume: false, letter: false }}
      onEdit={vi.fn()}
      onAttach={vi.fn()}
    />,
  );

describe("FieldRows: the AI's notes", () => {
  it("keeps a draft's note to check it, and says what's missing where it couldn't answer", () => {
    show({ f1: { value: "Your product helps people.", by: "ai" } });
    expect(screen.getByText(/Check it: Dossier couldn't find what this rests on/)).toBeInTheDocument();
    expect(screen.getByText(/The AI couldn’t answer: Your profile doesn't say\./)).toBeInTheDocument();
  });

  it("drops the note once the user wrote the answer", () => {
    show({ f1: { value: "My own words.", by: "user" }, f2: { value: "One month", by: "user" } });
    expect(screen.queryByText(/Check it:/)).not.toBeInTheDocument();
    expect(screen.queryByText(/The AI couldn’t answer/)).not.toBeInTheDocument();
  });
});

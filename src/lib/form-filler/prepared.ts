import type { PreparedAnswer } from "@/lib/preparation/types";

import { normalizeExact, type PlannedField } from "./match";
import type { ScannedField } from "./types";
import type { RowEdit } from "./window";

// (Xperia fork) The answers prepared for an application put on the form the
// page really has: matched exactly, never by likeness.

/** What names a field from one reading of its form to the next: its label and options normalised (normalizeExact). */
export function answerRef(field: ScannedField): PreparedAnswer["ref"] {
  return { name: field.name, htmlId: field.htmlId, label: normalizeExact(field.label), kind: field.kind, options: field.options.map(normalizeExact).join("|") };
}

/** The plan with the prepared answers on it, as edits, and how many of them found no field. TODO(F6): it places none yet. */
export function mergePrepared(
  fields: readonly ScannedField[],
  plan: readonly PlannedField[],
  prepared: readonly PreparedAnswer[],
): { plan: PlannedField[]; edits: Record<string, RowEdit>; unmatched: number } {
  return { plan: [...plan], edits: {}, unmatched: prepared.length };
}

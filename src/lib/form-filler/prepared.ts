import type { PreparedAnswer } from "@/lib/preparation/types";

import { normalizeExact, type PlannedField } from "./match";
import type { ScannedField } from "./types";
import { isLeftAlone, type RowEdit } from "./window";

// (Xperia fork) The answers prepared for an application put on the form the
// page really has: matched exactly, never by likeness.

/** What names a field from one reading of its form to the next: its label and options normalised (normalizeExact). */
export function answerRef(field: ScannedField): PreparedAnswer["ref"] {
  return { name: field.name, htmlId: field.htmlId, label: normalizeExact(field.label), kind: field.kind, options: field.options.map(normalizeExact).join("|") };
}

export const sameRef = (a: PreparedAnswer["ref"], b: PreparedAnswer["ref"]) =>
  a.name === b.name && a.htmlId === b.htmlId && a.label === b.label && a.kind === b.kind && a.options === b.options;

/** Kinds that ask for the same: a list reads as a select on one system and as a combobox or buttons on its page. */
const KIND_GROUPS: Partial<Record<string, string>> = { select: "choice", radio: "choice", buttons: "choice", combobox: "choice", text: "text", textarea: "text", email: "text", tel: "text", url: "text" };
const kindGroup = (kind: string) => KIND_GROUPS[kind] ?? kind;

const CHANGED = "The form changed since you checked this answer: look at it.";

/** The one index of `list` that `is` holds for, or null when none or several do. */
function only<T>(list: readonly T[], is: (item: T, index: number) => boolean): number | null {
  const found = list.flatMap((item, index) => (is(item, index) ? [index] : []));
  return found.length === 1 ? found[0] : null;
}

/** The field an answer was made for, and whether its words and options are still the same. */
function fieldFor(answer: PreparedAnswer, fields: readonly ScannedField[], refs: readonly PreparedAnswer["ref"][]): { index: number; same: boolean } | null {
  const { ref } = answer;
  const alike = (index: number) =>
    refs[index].label === ref.label &&
    kindGroup(refs[index].kind) === kindGroup(ref.kind) &&
    // A combobox shows its options only once it's opened; the page checks the chosen one.
    (refs[index].options === ref.options || (fields[index].kind === "combobox" && fields[index].options.length === 0));
  const named = (index: number) => (ref.htmlId !== "" && refs[index].htmlId === ref.htmlId) || (ref.name !== "" && refs[index].name === ref.name);

  const index = only(refs, (_, at) => named(at) && alike(at)) ?? only(refs, (_, at) => named(at)) ?? only(refs, (_, at) => alike(at));
  return index === null ? null : { index, same: alike(index) };
}

/** The answer in the page's own words, or null when it isn't one of the field's options any more. */
function valueOn(field: ScannedField, answer: PreparedAnswer): { value: string; values?: string[] } | null {
  const option = (text: string) => field.options.find((entry) => normalizeExact(entry) === normalizeExact(text));
  if (field.kind === "checkbox") return answer.value === "true" || answer.value === "false" ? { value: answer.value } : null;
  if (field.kind === "checkboxes" || (field.kind === "select" && field.multiple)) {
    const values = (answer.values?.length ? answer.values : [answer.value]).map(option);
    return values.every((value): value is string => value !== undefined) ? { value: values.join(", "), values } : null;
  }
  if (field.options.length > 0) {
    const value = option(answer.value);
    return value === undefined ? null : { value };
  }
  // A list whose options show only once it's opened takes one choice at a time.
  if ((answer.values?.length ?? 0) > 1) return null;
  return { value: answer.values?.[0] ?? answer.value };
}

/**
 * The plan with the prepared answers on it. One the user or the AI wrote
 * becomes an edit; one from the profile stays the plan's, so it's never
 * older than the profile. A field whose words or options changed is marked
 * to look at. Consent, sensitive and diversity questions, files and fields
 * the page already filled are never touched. `unmatched` counts the required
 * answers that found no field, or a changed one: then nothing fills by itself.
 * `notes`, by field, are what to check in an AI draft, as the queue showed them.
 */
export function mergePrepared(
  fields: readonly ScannedField[],
  plan: readonly PlannedField[],
  prepared: readonly PreparedAnswer[],
): { plan: PlannedField[]; edits: Record<string, RowEdit>; unmatched: number; notes: Record<string, string> } {
  const refs = fields.map(answerRef);
  const merged = [...plan];
  const edits: Record<string, RowEdit> = {};
  const notes: Record<string, string> = {};
  const taken = new Set<number>();
  let unmatched = 0;

  for (const answer of prepared) {
    if (answer.value === "" && !answer.values?.length) continue;
    const miss = () => {
      if (answer.required) unmatched++;
    };
    const found = fieldFor(answer, fields, refs);
    if (!found || taken.has(found.index)) {
      miss();
      continue;
    }
    const field = fields[found.index];
    const row = merged[found.index];
    taken.add(found.index);
    // The page has a value already, or it's a question that's only the user's.
    if (field.hasValue) continue;
    if (field.kind === "file" || isLeftAlone(row) || row.classification.type === "eeo") {
      miss();
      continue;
    }
    const on = valueOn(field, answer);
    if (!on) {
      miss();
      continue;
    }
    if (!found.same) miss();
    const fromDossier = answer.by === "profile" && (row.status === "fill" || row.status === "review");
    if (fromDossier) {
      if (row.value !== on.value) {
        merged[found.index] = { ...row, status: "review", why: "This changed in your profile since you checked it." };
        if (found.same) miss();
      } else if (!found.same) merged[found.index] = { ...row, status: "review", why: CHANGED };
      continue;
    }
    if (!found.same || answer.by === "profile" || answer.by === "saved") {
      const review = !found.same || answer.review;
      merged[found.index] = {
        ...row,
        status: review ? "review" : "fill",
        why: !found.same ? CHANGED : review ? (answer.by === "saved" ? "What you answered to this question before." : "Check it.") : "",
        value: on.value,
        values: on.values,
        source: answer.by === "saved" ? "saved" : "profile",
      };
      continue;
    }
    edits[row.id] = { ...on, by: answer.by === "ai" ? "ai" : "user" };
    // A draft the profile doesn't back ("check it's true before sending") keeps saying so on the form too.
    if (answer.by === "ai" && answer.missing) notes[row.id] = answer.missing;
  }
  return { plan: merged, edits, unmatched, notes };
}

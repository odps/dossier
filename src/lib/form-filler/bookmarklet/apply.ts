import { attachFile, checkField, fileBoxOf, fileShown, fillField, highlight, withSubmitGuard, type Highlight } from "../fill";
import { pause } from "../dom";
import type { ScanResult } from "../scan";
import type { DossierMessage, FillResult } from "../types";
import type { NeedsYou } from "./panel";

// (Xperia fork) Fills what the user approved, one field after another, then
// looks at all of them again: sites take back, rewrite or redraw fields a
// moment after they change, above all once they've read a resume. Only what
// still holds then is green.

export type FillMessage = Extract<DossierMessage, { type: "fill" }>;

/** How long the page gets to react before the last look. */
const SETTLE_MS = 400;
/** Dropdowns open one by one: past this, the rest are left for the user. */
const DROPDOWNS_MS = 40_000;

/**
 * Fills the form, outlines every field it touched, and says what needs the
 * user. No submit gets through meanwhile. `stopped` cuts it short, when the
 * bookmarklet starts over.
 */
export function applyFill(scan: ScanResult, message: FillMessage, doc: Document, stopped: () => boolean = () => false): Promise<{ results: FillResult[]; needsYou: NeedsYou[]; filled: number }> {
  return withSubmitGuard(doc, async () => {
    const index = new Map(scan.fields.map((field, position) => [field.id, position]));
    const results: (FillResult & { review: boolean; what: "fill" | "attach" })[] = [];
    const checks: (() => void)[] = [];
    const end = Date.now() + DROPDOWNS_MS;

    for (const value of message.values) {
      if (stopped()) break;
      const position = index.get(value.id);
      if (position === undefined || typeof value.value !== "string" || (value.values !== undefined && !Array.isArray(value.values))) continue;
      const { kind } = scan.fields[position];
      const controls = scan.controls[position];
      const late = kind === "combobox" && Date.now() > end;
      const result = { ...(late ? { id: value.id, ok: false, why: "Choose this one yourself." } : await fillField(kind, controls, value)), review: value.review, what: "fill" as const };
      results.push(result);
      if (result.ok) checks.push(() => Object.assign(result, checkField(kind, controls, value)));
    }
    for (const file of message.files) {
      if (stopped()) break;
      const position = index.get(file.id);
      if (position === undefined || !(file.data instanceof ArrayBuffer)) continue;
      const input = scan.controls[position][0] as HTMLInputElement;
      const box = fileBoxOf(input);
      const before = box.textContent ?? "";
      const result: FillResult = attachFile(scan.controls[position], file);
      if (result.ok && !(await fileShown(input, box, file.name, before))) result.why = "Attached: check that the page shows it.";
      results.push({ ...result, review: file.review, what: "attach" });
    }
    if (checks.length > 0 && !stopped()) await pause(SETTLE_MS);
    for (const check of checks) check();

    const needsYou: NeedsYou[] = [];
    let filled = 0;
    const mark = (id: string, state: Highlight, why: string) => {
      const position = index.get(id);
      if (position === undefined || stopped()) return;
      const field = scan.fields[position];
      const controls = scan.controls[position];
      highlight(field.kind, controls, state);
      if (state === "filled") {
        filled++;
        return;
      }
      needsYou.push({
        label: field.label,
        why,
        focus: () => {
          controls[0].scrollIntoView({ block: "center", behavior: "smooth" });
          (controls[0] as HTMLElement).focus({ preventScroll: true });
        },
      });
    };
    for (const { id, ok, why, review, what } of results) {
      if (!ok) mark(id, "empty", why ?? (what === "fill" ? "Fill this in yourself." : "Attach it yourself."));
      else if (why || review) mark(id, "review", why ?? (what === "fill" ? "Filled: check it." : "Attached: check it's the right file."));
      else mark(id, "filled", "");
    }
    for (const { id } of message.unanswered) mark(id, "empty", "Dossier had no answer: fill it in yourself.");
    return { results: results.map(({ id, ok, why }) => (why ? { id, ok, why: why.slice(0, 300) } : { id, ok })), needsYou, filled };
  });
}

import { normalize } from "./match";
import { groupChoices, selectChoices, visibleAncestor } from "./scan";
import type { FieldKind, FillFile, FillResult, FillValue } from "./types";

// (Xperia fork) Puts the values the user approved into the form on the
// page, the way typing would: through the control's own value setter, then
// the input, change and blur events, so React, Vue and Angular forms take
// them. Choices are picked by their text, files attached with DataTransfer.
// It never submits anything, and never touches a field it wasn't given.

export type Highlight = "filled" | "review" | "empty";

const COLORS: Record<Highlight, string> = { filled: "#1a7f37", review: "#b35900", empty: "#b35900" };
const MARK = "data-dossier-fill";
const previous = new WeakMap<Element, [string, string]>();

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
type Realm = typeof globalThis;

/** The window the element lives in, whose constructors it needs (frames have their own). */
const realmOf = (element: Element) => (element.ownerDocument.defaultView ?? window) as unknown as Realm;

function fire(element: Element, ...types: string[]) {
  const realm = realmOf(element);
  for (const type of types) {
    const event = type === "blur" ? new realm.FocusEvent("blur") : type === "focusout" ? new realm.FocusEvent("focusout", { bubbles: true }) : new realm.Event(type, { bubbles: true });
    element.dispatchEvent(event);
  }
}

/** Sets the value through the prototype's setter, which frameworks that track the value (React) notice. */
function setValue(control: Control, value: string) {
  const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(control), "value")?.set;
  if (setter) setter.call(control, value);
  else control.value = value;
}

const same = (a: string, b: string) => normalize(a) === normalize(b);

/** Ticks or unticks a box as a click would, so the page's handlers run. */
function setChecked(input: HTMLInputElement, checked: boolean) {
  if (input.checked === checked) return;
  input.click();
  if (input.checked !== checked) {
    input.checked = checked;
    fire(input, "input", "change");
  }
}

/**
 * Runs `run` with every submit of the page stopped, so nothing that filling
 * sets off can send the form.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- TODO(F5): nothing calls it yet, and it must not run unguarded.
export async function withSubmitGuard<T>(doc: Document, run: () => Promise<T>): Promise<T> {
  throw new Error("withSubmitGuard: not implemented");
}

/** Fills one field; `controls` are the scan's for it. A promise, since a modern dropdown opens first (controls.ts). */
export async function fillField(kind: FieldKind, controls: Element[], fill: FillValue): Promise<FillResult> {
  const id = fill.id;
  try {
    const first = controls[0] as Control;
    if (!first?.isConnected) return { id, ok: false, why: "It's no longer on the page." };
    switch (kind) {
      case "select": {
        const select = first as HTMLSelectElement;
        const wanted = fill.values ?? [fill.value];
        const choices = selectChoices(select).filter((choice) => wanted.some((value) => same(choice.text, value)));
        if (choices.length === 0) return { id, ok: false, why: "That option isn't there." };
        if (select.multiple) for (const choice of choices) choice.option.selected = true;
        else setValue(select, choices[0].option.value);
        fire(select, "input", "change", "focusout");
        return { id, ok: true };
      }
      case "radio": {
        const choice = groupChoices(controls as HTMLInputElement[]).find((entry) => same(entry.text, fill.value));
        if (!choice) return { id, ok: false, why: "That option isn't there." };
        setChecked(choice.input, true);
        return { id, ok: true };
      }
      case "checkbox":
        setChecked(first as HTMLInputElement, fill.value === "true");
        return { id, ok: true };
      case "checkboxes": {
        const wanted = fill.values ?? [];
        const choices = groupChoices(controls as HTMLInputElement[]).filter((entry) => wanted.some((value) => same(entry.text, value)));
        if (choices.length === 0) return { id, ok: false, why: "Those options aren't there." };
        for (const choice of choices) setChecked(choice.input, true);
        return { id, ok: true };
      }
      case "file":
        return { id, ok: false, why: "Files are attached separately." };
      case "combobox":
        // Typing shows the site's suggestions; picking one is left to the user.
        setValue(first, fill.value);
        fire(first, "input");
        return { id, ok: true };
      default:
        setValue(first, fill.value);
        fire(first, "input", "change", "blur", "focusout");
        return first.value !== "" ? { id, ok: true } : { id, ok: false, why: "The page refused the value." };
    }
  } catch {
    return { id, ok: false, why: "The page refused the value." };
  }
}

/** Attaches a file to a file input, as choosing it would. */
export function attachFile(controls: Element[], file: FillFile): FillResult {
  const input = controls[0] as HTMLInputElement;
  const realm = realmOf(input);
  if (!input?.isConnected) return { id: file.id, ok: false, why: "It's no longer on the page." };
  if (typeof realm.DataTransfer !== "function") return { id: file.id, ok: false, why: "This browser can't attach files from a script: attach it yourself." };
  try {
    const transfer = new realm.DataTransfer();
    transfer.items.add(new realm.File([file.data], file.name, { type: file.type }));
    input.files = transfer.files;
    fire(input, "input", "change");
    return { id: file.id, ok: input.files?.length === 1 };
  } catch {
    return { id: file.id, ok: false, why: "The page refused the file: attach it yourself." };
  }
}

/** The element to outline: the control, a group's box, or a hidden file input's visible wrapper. */
function outlined(kind: FieldKind, controls: Element[]): HTMLElement {
  if (kind === "radio" || kind === "checkboxes") {
    const set = controls[0].closest("fieldset, [role=radiogroup], [role=group]");
    if (set && controls.every((control) => set.contains(control))) return set as HTMLElement;
    let box = controls[0].parentElement;
    while (box && !controls.every((control) => box!.contains(control))) box = box.parentElement;
    return (box ?? controls[0]) as HTMLElement;
  }
  return visibleAncestor(controls[0]) as HTMLElement;
}

/** Outlines a field: green when filled, amber when it needs the user (dashed when Dossier left it empty). */
export function highlight(kind: FieldKind, controls: Element[], state: Highlight) {
  const element = outlined(kind, controls);
  if (!previous.has(element)) previous.set(element, [element.style.getPropertyValue("outline"), element.style.getPropertyValue("outline-offset")]);
  element.style.setProperty("outline", `2px ${state === "empty" ? "dashed" : "solid"} ${COLORS[state]}`, "important");
  element.style.setProperty("outline-offset", "2px", "important");
  element.setAttribute(MARK, state);
}

/** Takes every outline away again. */
export function clearHighlights(doc: Document) {
  doc.querySelectorAll(`[${MARK}]`).forEach((element) => {
    const html = element as HTMLElement;
    const [outline, offset] = previous.get(html) ?? ["", ""];
    html.style.setProperty("outline", outline);
    html.style.setProperty("outline-offset", offset);
    html.removeAttribute(MARK);
  });
}

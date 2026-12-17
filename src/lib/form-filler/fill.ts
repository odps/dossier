import { chooseOption, chosenText, selectBoxOf } from "./controls";
import { fire, pause, realmOf, setValue, waitFor } from "./dom";
import { normalizeExact } from "./match";
import { controlsIn, groupChoices, isHidden, isPressed, isSendButton, rootsOf, selectChoices, visibleAncestor } from "./scan";
import type { FieldKind, FillFile, FillResult, FillValue } from "./types";

// (Xperia fork) Puts the values the user approved into the form on the
// page, the way typing would: through the control's own value setter, then
// the input, change and blur events, so React, Vue and Angular forms take
// them. Choices are picked by their text, files attached with DataTransfer.
// Each answer is read back from the page: one it can't see there is never
// reported as filled. It never submits anything, and never touches a field
// it wasn't given.

export type Highlight = "filled" | "review" | "empty";

const COLORS: Record<Highlight, string> = { filled: "#1a7f37", review: "#b35900", empty: "#b35900" };
const MARK = "data-dossier-fill";
const previous = new WeakMap<Element, [string, string]>();

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

const GONE = "It's no longer on the page.";
const NOT_THERE = "That option isn't there.";
const CHANGED = "The page changed it: check it.";
/** How long a button of the site's own may take to show it's pressed, and a file to be named on the page. */
const PRESS_MS = 1000;
const FILE_MS = 2500;

/** The choice with exactly these words; null too when two read the same. */
function choiceFor<T extends { text: string }>(choices: readonly T[], value: string): T | null {
  const same = choices.filter((choice) => choice.text === value);
  const alike = same.length > 0 ? same : choices.filter((choice) => normalizeExact(choice.text) === normalizeExact(value));
  return alike.length === 1 ? alike[0] : null;
}

/** The choices for several values, and whether all of them were there. */
function choicesFor<T extends { text: string }>(choices: readonly T[], values: readonly string[]): { found: T[]; all: boolean } {
  const found = values.map((value) => choiceFor(choices, value)).filter((choice) => choice !== null);
  return { found, all: found.length === values.length };
}

/** Whether a select has these chosen: all of them, or the one a single choice shows. */
const isSelected = (select: HTMLSelectElement, choices: readonly { option: HTMLOptionElement }[]) =>
  choices.length > 0 && (select.multiple ? choices.every((choice) => choice.option.selected) : select.selectedIndex === choices[0].option.index);

/** Ticks or unticks a box as a click would, so the page's handlers run. False when only forcing it did: the page may not know. */
function setChecked(input: HTMLInputElement, checked: boolean): boolean {
  if (input.checked === checked) return true;
  input.click();
  if (input.checked === checked) return true;
  input.checked = checked;
  fire(input, "input", "change");
  return false;
}

/**
 * Runs `run` with every submit of the page stopped, so nothing that filling
 * sets off can send the form: not a button without a type inside it, nor a
 * script of the page's that sends it on a change. However it ends, the page
 * gets its own back: the user is who submits.
 */
export async function withSubmitGuard<T>(doc: Document, run: () => Promise<T>): Promise<T> {
  const undo: (() => void)[] = [];
  const stop = (event: Event) => {
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  try {
    for (const root of rootsOf(doc)) {
      // The window hears it before the page does; an event in a shadow root never gets there.
      const view = root.nodeType === 9 ? (root as Document).defaultView : null;
      const target = view ?? root;
      target.addEventListener("submit", stop, true);
      undo.push(() => target.removeEventListener("submit", stop, true));
      if (view) undo.push(holdSubmit((view as unknown as typeof globalThis).HTMLFormElement.prototype));
    }
    return await run();
  } finally {
    // What the page does right after a change counts as part of filling.
    await pause(0);
    for (const restore of undo) restore();
  }
}

/**
 * Where a held submit keeps the page's own, on the prototype itself: a
 * bookmarklet clicked again is another copy of this script, whose fill may
 * start before the first one's ends.
 */
const HOLD = Symbol.for("dossier-fill.held-submit");
type Hold = { own: PropertyDescriptor; held: () => void; count: number };

/** Makes a form's own submit, which sends no event, do nothing; returns what puts it back once no fill holds it. */
function holdSubmit(prototype: HTMLFormElement): () => void {
  const slot = prototype as unknown as Record<symbol, Hold | undefined>;
  let hold = slot[HOLD];
  if (!hold) {
    const own = Object.getOwnPropertyDescriptor(prototype, "submit");
    if (!own?.configurable || typeof own.value !== "function") return () => {};
    const held = () => {};
    Object.defineProperty(prototype, "submit", { ...own, value: held });
    hold = { own, held, count: 0 };
    Object.defineProperty(prototype, HOLD, { value: hold, configurable: true });
  }
  const mine = hold;
  mine.count++;
  let given = false;
  return () => {
    if (given) return;
    given = true;
    if (--mine.count > 0) return;
    delete slot[HOLD];
    // Unless the page has put its own there meanwhile.
    if (Object.getOwnPropertyDescriptor(prototype, "submit")?.value === mine.held) Object.defineProperty(prototype, "submit", mine.own);
  };
}

/** Text without the spaces and signs a site's mask may add: "600 00-00 00" is "600000000". */
const bare = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

/** What's wrong with a text field's value now, if anything. */
function textTrouble(kind: FieldKind, control: Control, value: string): Pick<FillResult, "ok" | "why"> {
  const now = control.value;
  if (now === "") return { ok: false, why: "The page refused the value." };
  if (now === value || bare(now) === bare(value) || (kind === "number" && Number(now) === Number(value))) return { ok: true };
  return { ok: true, why: CHANGED };
}

const ok = (id: string, why?: string): FillResult => (why ? { id, ok: true, why } : { id, ok: true });

/** Fills one field; `controls` are the scan's for it. A promise, since a modern dropdown opens first (controls.ts). */
export async function fillField(kind: FieldKind, controls: Element[], fill: FillValue): Promise<FillResult> {
  const id = fill.id;
  const no = (why: string): FillResult => ({ id, ok: false, why });
  try {
    const first = controls[0] as Control;
    if (!first?.isConnected) return no(GONE);
    switch (kind) {
      case "select": {
        const select = first as HTMLSelectElement;
        const { found, all } = choicesFor(selectChoices(select), select.multiple ? (fill.values ?? [fill.value]) : [fill.values?.[0] ?? fill.value]);
        if (found.length === 0) return no(NOT_THERE);
        if (select.multiple) for (const choice of found) choice.option.selected = true;
        else {
          setValue(select, found[0].option.value);
          // Two options can have one value.
          if (select.selectedIndex !== found[0].option.index) found[0].option.selected = true;
        }
        fire(select, "input", "change", "focusout");
        if (!isSelected(select, found)) return no("The page refused the choice.");
        return ok(id, all ? undefined : "Some of the options aren't there: check it.");
      }
      case "radio": {
        const choice = choiceFor(groupChoices(controls as HTMLInputElement[]), fill.value);
        if (!choice) return no(NOT_THERE);
        const taken = setChecked(choice.input, true);
        if (!choice.input.checked) return no("The page refused the choice.");
        return ok(id, taken ? undefined : "The page may not have taken it: check it.");
      }
      case "buttons": {
        const choice = choiceFor(groupChoices(controls), fill.value);
        if (!choice) return no(NOT_THERE);
        if (isSendButton(choice.text)) return no("Choose this one yourself.");
        // Pressing a chosen one again would take it back.
        if (!isPressed(choice.input)) (choice.input as HTMLElement).click();
        const pressed = await waitFor(first.ownerDocument, PRESS_MS, () => (isPressed(choice.input) ? true : null));
        return pressed ? ok(id) : no("The page didn't take it: choose this one yourself.");
      }
      case "checkbox": {
        const taken = setChecked(first as HTMLInputElement, fill.value === "true");
        return ok(id, taken ? undefined : "The page may not have taken it: check it.");
      }
      case "checkboxes": {
        const { found, all } = choicesFor(groupChoices(controls as HTMLInputElement[]), fill.values ?? [fill.value]);
        if (found.length === 0) return no("Those options aren't there.");
        const taken = found.map((choice) => setChecked(choice.input, true)).every(Boolean);
        if (!all) return ok(id, "Some of the options aren't there: check it.");
        return ok(id, taken ? undefined : "The page may not have taken it: check it.");
      }
      case "file":
        return no("Files are attached separately.");
      case "combobox": {
        const notes: string[] = [];
        for (const value of fill.values ?? [fill.value]) {
          const { ok: chosen, why } = await chooseOption(first, [value]);
          if (!chosen) return no(why ?? "Choose this one yourself.");
          if (why) notes.push(why);
        }
        return ok(id, notes[0]);
      }
      default:
        setValue(first, fill.value);
        fire(first, "input", "change", "blur", "focusout");
        return { id, ...textTrouble(kind, first, fill.value) };
    }
  } catch {
    return no("The page refused the value.");
  }
}

/** The same field a moment later, once the page has reacted: null while it still holds, else what happened to it. */
export function checkField(kind: FieldKind, controls: Element[], fill: FillValue): Pick<FillResult, "ok" | "why"> | null {
  const first = controls[0] as Control;
  if (!first.isConnected) return { ok: true, why: "The page redrew this field: check it." };
  const lost = { ok: false, why: "The page took it back: fill this in yourself." };
  switch (kind) {
    case "select": {
      const select = first as HTMLSelectElement;
      const { found } = choicesFor(selectChoices(select), select.multiple ? (fill.values ?? [fill.value]) : [fill.values?.[0] ?? fill.value]);
      return isSelected(select, found) ? null : lost;
    }
    case "radio":
    case "checkboxes":
    case "buttons": {
      const { found } = choicesFor(groupChoices(controls), fill.values ?? [fill.value]);
      return found.length > 0 && found.every(({ input }) => (kind === "buttons" ? isPressed(input) : (input as HTMLInputElement).checked)) ? null : lost;
    }
    case "checkbox":
      return (first as HTMLInputElement).checked === (fill.value === "true") ? null : lost;
    case "combobox":
      return chosenText(first) ? null : lost;
    case "file":
      return null;
    default: {
      const now = textTrouble(kind, first, fill.value);
      return now.ok && !now.why ? null : now.ok ? now : lost;
    }
  }
}

/** Attaches a file to a file input, as choosing it would. */
export function attachFile(controls: Element[], file: FillFile): FillResult {
  const input = controls[0] as HTMLInputElement;
  if (!input?.isConnected) return { id: file.id, ok: false, why: GONE };
  const realm = realmOf(input);
  if (typeof realm.DataTransfer !== "function") return { id: file.id, ok: false, why: "This browser can't attach files from a script: attach it yourself." };
  try {
    const transfer = new realm.DataTransfer();
    transfer.items.add(new realm.File([file.data], file.name, { type: file.type }));
    input.files = transfer.files;
    if (input.files?.length !== 1) return { id: file.id, ok: false, why: "The page refused the file: attach it yourself." };
    fire(input, "input", "change");
    return { id: file.id, ok: true };
  } catch {
    return { id: file.id, ok: false, why: "The page refused the file: attach it yourself." };
  }
}

/** The part of the page that's only a file input's: where its name shows once the page has it. */
export function fileBoxOf(input: Element): Element {
  let box = input;
  for (let level = 0; level < 6; level++) {
    const parent = box.parentElement;
    if (!parent || /^(FORM|BODY|HTML)$/.test(parent.tagName) || controlsIn(parent).some((control) => control !== input)) break;
    box = parent;
  }
  return box;
}

/**
 * Whether the page shows the file attached: its name beside the input, where
 * it wasn't before (`before`, the box's text then: "Resume" is a label too),
 * or an input of the browser's own, in sight and still holding it. Sites
 * with an upload of their own may pay no heed to the input.
 */
export async function fileShown(input: HTMLInputElement, box: Element, name: string, before: string): Promise<boolean> {
  const wanted = bare(name.replace(/\.[a-z]{2,5}$/i, ""));
  const named = wanted !== "" && !bare(before).includes(wanted);
  const shown = () => {
    if (named && box.isConnected && bare(box.textContent ?? "").includes(wanted)) return true;
    const { width, height } = input.getBoundingClientRect();
    const native = input.isConnected && !isHidden(input) && width > 20 && height > 10 && realmOf(input).getComputedStyle(input).opacity !== "0";
    return native && input.files?.length === 1 ? true : null;
  };
  return (await waitFor(input.ownerDocument, FILE_MS, shown)) ?? false;
}

/** The element to outline: the control, a group's box, or a hidden file input's visible wrapper. */
function outlined(kind: FieldKind, controls: Element[]): HTMLElement {
  // The input inside a react-select is as wide as what's typed in it.
  const list = kind === "combobox" ? selectBoxOf(controls[0]) : null;
  if (list) return list as HTMLElement;
  if (kind === "radio" || kind === "checkboxes" || kind === "buttons") {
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

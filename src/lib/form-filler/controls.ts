import { fire, pause, realmOf, setValue, waitFor } from "./dom";
import { normalizeExact, pickOption } from "./match";

// (Xperia fork) Choosing in a dropdown that isn't a <select> (react-select,
// Ashby's): it's opened, the option clicked, and what it then shows checked.
// Never with Enter, which could send the form. What can't be confirmed is
// left as it was, for the user.

const OPEN_MS = 1500;
/** How long a list may take to answer what was typed: places are looked up on the site's server. */
const SEARCH_MS = 3000;
const LISTS = '[role="listbox"]';
/** The parts of a react-select, by the names its classes end in with and without a prefix. */
const BOX = /(^|\s)(\S+__control|css-\S+-control)(\s|$)/;
const CHOSEN = '[class*="__single-value"], [class*="-singleValue"]';
const CHOSEN_MANY = '[class*="__multi-value__label"]';

const textOf = (element: Element) => (element.textContent ?? "").replace(/\s+/g, " ").trim();

/** The box of a react-select around its small input: what a person sees and clicks. Null for any other control. */
export function selectBoxOf(control: Element): Element | null {
  let node = control.parentElement;
  for (let level = 0; node && level < 6; level++, node = node.parentElement) if (BOX.test(node.getAttribute("class") ?? "")) return node;
  return null;
}

/** Each thing a dropdown shows as chosen; what's only typed in a react-select isn't. */
function chosenTexts(control: Element): string[] {
  const box = selectBoxOf(control);
  if (!box) return [((control as HTMLInputElement).value ?? "").trim()].filter(Boolean);
  const one = box.querySelector(CHOSEN);
  return one ? [textOf(one)] : Array.from(box.querySelectorAll(CHOSEN_MANY), textOf);
}

/** What a dropdown shows as chosen, "" for nothing. */
export const chosenText = (control: Element) => chosenTexts(control).join(", ");

function isShown(element: Element): boolean {
  if (!element.isConnected || element.closest("[hidden]")) return false;
  const style = realmOf(element).getComputedStyle(element);
  return style.display !== "none" && style.visibility !== "hidden";
}

const shownLists = (doc: Document) => Array.from(doc.querySelectorAll(LISTS)).filter(isShown);

/** The control's open list: the one it names, the one in its box, or the only one that appeared since it was pressed. */
function listOf(control: Element, before: readonly Element[]): Element | null {
  const doc = control.ownerDocument;
  const root = control.getRootNode() as Document | ShadowRoot;
  const named = `${control.getAttribute("aria-controls") ?? ""} ${control.getAttribute("aria-owns") ?? ""}`.split(/\s+/).filter(Boolean);
  for (const id of named) {
    const element = root.getElementById(id) ?? doc.getElementById(id);
    const list = element && (element.matches(LISTS) ? element : (element.querySelector(LISTS) ?? element));
    if (list && isShown(list)) return list;
  }
  const own = selectBoxOf(control)?.parentElement?.querySelector(`${LISTS}, [class*="__menu"], [class*="-menu"]`);
  if (own && isShown(own)) return own;
  const fresh = shownLists(doc).filter((list) => !before.includes(list));
  return fresh.length === 1 ? fresh[0] : null;
}

type Choice = { element: Element; text: string };

function choicesIn(list: Element | null): Choice[] {
  if (!list) return [];
  const roles = Array.from(list.querySelectorAll('[role="option"]'));
  const options = roles.length > 0 ? roles : Array.from(list.querySelectorAll('[class*="__option"], [class*="-option"]'));
  return options.filter((option) => option.getAttribute("aria-disabled") !== "true").map((element) => ({ element, text: textOf(element) }));
}

function mouse(element: Element, ...types: string[]) {
  const realm = realmOf(element);
  for (const type of types) element.dispatchEvent(new realm.MouseEvent(type, { bubbles: true, cancelable: true, composed: true, button: 0 }));
}

const key = (element: Element, name: "ArrowDown" | "Escape") => element.dispatchEvent(new (realmOf(element).KeyboardEvent)("keydown", { key: name, code: name, bubbles: true, cancelable: true, composed: true }));

/** Focuses it, or leaves it. Behind Dossier's window the browser holds the events back, so they're made. */
function focus(control: Element, on: boolean) {
  const held = !control.ownerDocument.hasFocus();
  if (on) (control as HTMLElement).focus({ preventScroll: true });
  else (control as HTMLElement).blur();
  if (held) fire(control, ...(on ? ["focus", "focusin"] : ["blur", "focusout"]));
}

/**
 * Whether what it shows is `text`: its very words, or a short or long form of
 * them ("+34" for "Spain +34"). `prior` is what a plain input held before the
 * click: still holding just that, it may not have taken anything.
 */
function shows(control: Element, text: string, before: readonly Element[], prior: string): "same" | "alike" | null {
  const wanted = normalizeExact(text);
  const shown = chosenTexts(control).map(normalizeExact).filter(Boolean);
  if (!wanted || shown.length === 0) return null;
  if (!selectBoxOf(control)) {
    // A plain input may only hold what was typed: choosing also closes its list.
    if (control.getAttribute("aria-expanded") === "true" || listOf(control, before)) return null;
    if (shown[0] === normalizeExact(prior)) return shown[0] === wanted ? "alike" : null;
  }
  if (shown.includes(wanted)) return "same";
  return shown.some((one) => ` ${wanted} `.includes(` ${one} `) || ` ${one} `.includes(` ${wanted} `)) ? "alike" : null;
}

/** Chooses the first of `candidates` the control offers; `ok` only when the page shows it chosen. With `ok`, `why` says what to check. */
export async function chooseOption(
  control: Element,
  candidates: readonly string[],
  options?: { timeoutMs?: number },
): Promise<{ ok: boolean; chosen?: string; why?: string }> {
  const openMs = options?.timeoutMs ?? OPEN_MS;
  const input = control as HTMLInputElement;
  const doc = control.ownerDocument;
  const wanted = candidates.filter((candidate) => candidate.trim() !== "");
  if (wanted.length === 0) return { ok: false, why: "Choose this one yourself." };
  const typed = input.value ?? "";
  const current = normalizeExact(chosenText(control));
  if (current && selectBoxOf(control) && wanted.some((candidate) => normalizeExact(candidate) === current)) return { ok: true, chosen: chosenText(control) };

  const before = shownLists(doc);
  const list = () => listOf(control, before);
  const find = (): (Choice & { sure: boolean }) | null => {
    const choices = choicesIn(list());
    const texts = choices.map((choice) => choice.text);
    for (const candidate of wanted) {
      const picked = pickOption(texts, candidate);
      if (!picked) continue;
      const same = choices.filter((choice) => choice.text === picked.option);
      return { ...same[0], sure: picked.sure && same.length === 1 };
    }
    return null;
  };

  /** Leaves it as it was: no text typed, no list open. */
  const giveUp = async (why: string) => {
    if (input.value !== typed) {
      setValue(input, typed);
      fire(control, "input");
    }
    focus(control, false);
    // Leaving closes most lists; Escape only then, since it can also close a form in a dialog.
    if (await waitFor(doc, 150, () => (list() ? null : true))) return { ok: false, why };
    key(control, "Escape");
    return { ok: false, why };
  };

  focus(control, true);
  await Promise.resolve();
  if (!list()) {
    const target = selectBoxOf(control) ?? control;
    mouse(target, "mousedown", "mouseup");
    if (!(await waitFor(doc, openMs / 10, list))) {
      mouse(target, "click");
      if (!(await waitFor(doc, openMs / 4, list))) {
        key(control, "ArrowDown");
        await waitFor(doc, openMs / 2, list);
      }
    }
  }
  let choice = list() ? await waitFor(doc, openMs / 5, find) : null;

  const typable = control.tagName === "INPUT" && !input.readOnly && control.getAttribute("aria-autocomplete") !== "none" && control.getAttribute("inputmode") !== "none";
  if (!choice && typable) {
    // Long lists show only what's typed, and places are searched: the town, then the right country among them.
    setValue(input, wanted[0].split(",")[0].trim());
    fire(control, "input");
    choice = await waitFor(doc, Math.max(openMs, options?.timeoutMs === undefined ? SEARCH_MS : 0), find);
    if (choice && !choice.sure) {
      // More may be on its way, and then it may not be the only one.
      await pause(openMs / 6);
      choice = find();
    }
  }
  if (!choice) return giveUp(list() ? "None of its options is clearly this one: choose it yourself." : "Its list didn’t open: choose this one yourself.");
  if (choice.element.closest("a[href]") || choice.element.querySelector("a[href]")) return giveUp("Choose this one yourself.");

  const { element, text, sure } = choice;
  const prior = input.value ?? "";
  mouse(element, "mouseover", "mousemove", "mousedown", "mouseup", "click");
  if (!(await waitFor(doc, openMs / 2, () => shows(control, text, before, prior)))) return giveUp("The page didn’t take it: choose this one yourself.");
  focus(control, false);
  // Some forget a choice that they didn't take for good.
  await pause(0);
  const shown = shows(control, text, before, prior);
  if (!shown) return giveUp("The page didn’t keep it: choose this one yourself.");
  if (sure && shown === "same") return { ok: true, chosen: text };
  return { ok: true, chosen: text, why: `It chose “${text.slice(0, 120)}”: check it.` };
}

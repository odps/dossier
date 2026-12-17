import { chosenText, selectBoxOf } from "./controls";
import type { FieldKind, FrameNote, ScannedField } from "./types";

// (Xperia fork) Reads the form on a career site: each control a person
// would fill, with the text that says what it is. It runs inside the
// bookmarklet, on any site, so it uses the DOM only, never the page's own
// code, and works across frames (no instanceof checks, which differ per
// frame). Values the page already holds never leave it: only whether a
// field has one.

export type ScanResult = {
  fields: ScannedField[];
  /** The controls behind each field, in the same order: one, or a group of radios or checkboxes. */
  controls: Element[][];
  /** Frames of other sites that look like application forms, which this script can't reach. */
  frames: FrameNote[];
};

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

const MAX_FIELDS = 300;
const MAX_OPTIONS = 250;
const MAX_LABEL = 300;
const CONTROL_TAGS = new Set(["INPUT", "SELECT", "TEXTAREA", "BUTTON"]);
const SKIPPED_TEXT_TAGS = new Set(["SCRIPT", "STYLE", "TEMPLATE", "NOSCRIPT", "OPTION", "SVG"]);
/** Never filled: buttons, secrets, search boxes and the rest. */
const SKIPPED_TYPES = new Set(["hidden", "submit", "button", "reset", "image", "password", "search", "color", "range"]);
/** CAPTCHAs and bot checks are the user's alone. */
const CAPTCHA = /captcha|recaptcha|turnstile|g-recaptcha-response|arkose|funcaptcha/i;
/** Hosts of applicant tracking systems that embed their forms in a frame on the company's site. */
const ATS_HOSTS =
  /greenhouse\.io|lever\.co|ashbyhq\.com|workable\.com|smartrecruiters\.com|personio\.(de|com)|teamtailor\.com|bamboohr\.com|myworkdayjobs\.com|workday\.com|join\.com|recruitee\.com|jobvite\.com|icims\.com|successfactors\.(com|eu)|taleo\.net|breezy\.hr|jazzhr\.com|pinpointhq\.com|homerun\.co|softgarden\.(io|de)|factorialhr\.com|kenjo\.io|oraclecloud\.com|rippling\.com|dover\.com|comeet\.(co|com)|manatal\.com|zohorecruit/i;
/** Frames that are never a form: ads, video, captchas, analytics. */
const JUNK_FRAMES = /captcha|doubleclick|googletagmanager|google-analytics|facebook|youtube|vimeo|stripe|intercom|hotjar|cookie|consent|onetrust|cookiebot|linkedin\.com\/embed|twitter|x\.com/i;

// The bookmarklet is ASCII, and esbuild leaves regex literals as written, so
// the few non-ASCII characters to match are in strings.
/** "*", "✱" and "∗". */
const REQUIRED_MARKS = new RegExp("[*\\u2731\\u2217]+", "g");

/** "Are you based in Chicago? Required": the mark some sites set beside the label, not a label that ends in the word. */
const REQUIRED_END = /(^|\s)(Required|REQUIRED|Obligatorio|OBLIGATORIO|Obligatoria|Requerido)$|([?.:!]\s*)(required|obligatorio|obligatoria|requerido)$/;
const REQUIRED_PARENS = /\((required|obligatorio|obligatoria|requerido)\)/i;

/** Collapses whitespace and drops the marks sites put on required fields. */
function cleanText(text: string): string {
  return text
    .replace(REQUIRED_MARKS, " ")
    .replace(/\((required|obligatorio|obligatoria|requerido)\)/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** A label as read, and whether it's marked as required. */
function readLabel(raw: string): { label: string; required: boolean } {
  const marked = new RegExp(REQUIRED_MARKS.source).test(raw) || REQUIRED_PARENS.test(raw);
  const text = cleanText(raw);
  if (!REQUIRED_END.test(text)) return { label: text, required: marked };
  return { label: text.replace(REQUIRED_END, "$3").trim(), required: true };
}

const cap = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

/** The text inside a node as read, without the text of controls, options, scripts and `exclude`. */
function textOf(node: Node, exclude?: ReadonlySet<Element>): string {
  let out = "";
  node.childNodes.forEach((child) => {
    if (child.nodeType === 3) {
      out += child.textContent ?? "";
      return;
    }
    if (child.nodeType !== 1) return;
    const element = child as Element;
    if (exclude?.has(element) || CONTROL_TAGS.has(element.tagName) || SKIPPED_TEXT_TAGS.has(element.tagName.toUpperCase())) return;
    out += ` ${textOf(element, exclude)} `;
  });
  return out;
}

const textById = (root: Document | ShadowRoot, ids: string | null) =>
  (ids ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .map((id) => {
      const target = root.getElementById(id);
      return target ? textOf(target) || (target.getAttribute("aria-label") ?? "") : "";
    })
    .join(" ");

/** The first text that says something, as written: its marks tell a required field (readLabel). */
const firstText = (...texts: (string | null | undefined)[]) => texts.find((text) => text && cleanText(text)) ?? "";

const rootOf = (element: Element) => element.getRootNode() as Document | ShadowRoot;

/** The element above, crossing out of a shadow root into its host. */
function parentOf(element: Element): Element | null {
  if (element.parentElement) return element.parentElement;
  const root = element.parentNode;
  return root && root.nodeType === 11 && "host" in root ? (root as ShadowRoot).host : null;
}

/** Whether a person can't see it: hidden, display: none or visibility: hidden, on it or above it. */
export function isHidden(element: Element): boolean {
  const view = element.ownerDocument.defaultView;
  for (let node: Element | null = element; node; node = parentOf(node)) {
    if ((node as HTMLElement).hidden) return true;
    const style = view?.getComputedStyle(node);
    if (style && (style.display === "none" || (node === element && style.visibility === "hidden"))) return true;
  }
  return false;
}

/** The closest element a person can see, from `element` up: where a hidden file input's highlight goes. */
export function visibleAncestor(element: Element): Element {
  for (let node: Element | null = element; node; node = parentOf(node)) if (!isHidden(node)) return node;
  return element;
}

/** Whether it's part of a CAPTCHA or bot check. */
function inCaptcha(element: Element): boolean {
  for (let node: Element | null = element, level = 0; node && level < 6; node = parentOf(node), level++) {
    const marks = `${node.id} ${node.getAttribute("class") ?? ""} ${node.getAttribute("name") ?? ""}`;
    if (CAPTCHA.test(marks)) return true;
  }
  return false;
}

/** The controls inside an element that a person fills. */
export const controlsIn = (element: Element) => Array.from(element.querySelectorAll("input, select, textarea")).filter((control) => (control as HTMLInputElement).type !== "hidden");

/** A choice made of buttons: pressed ones, or radios that aren't inputs. */
const CHOICE_BUTTONS = "button[aria-pressed], [role=radio]:not(input)";

/** What else in an element asks for an answer. */
const othersIn = (element: Element, own: ReadonlySet<Element>) => [...controlsIn(element), ...element.querySelectorAll(CHOICE_BUTTONS)].filter((control) => !own.has(control));
/** The same, only what a person sees. */
const othersSeen = (element: Element, own: ReadonlySet<Element>) => othersIn(element, own).filter((control) => control.getAttribute("aria-hidden") !== "true" && !isHidden(control));

/**
 * Text near a control without a label: its wrapper's text when the wrapper
 * holds nothing else to fill, else the closest text before it.
 */
function nearbyText(start: Element, own: ReadonlySet<Element>): string {
  let node = start;
  for (let level = 0; level < 5; level++) {
    const parent = parentOf(node);
    if (!parent || parent.tagName === "FORM" || parent.tagName === "BODY") break;
    if (othersIn(parent, own).length === 0) {
      const text = textOf(parent, own);
      if (cleanText(text)) return cleanText(text).length <= 200 ? text : "";
      node = parent;
      continue;
    }
    for (let sibling = node.previousElementSibling, i = 0; sibling && i < 3; sibling = sibling.previousElementSibling, i++) {
      if (othersIn(sibling, own).length > 0) break;
      const text = textOf(sibling);
      if (cleanText(text)) return cleanText(text).length <= 200 ? text : "";
    }
    break;
  }
  return "";
}

/** The labels tied to a control; a button can have one too. */
const labelsOf = (control: Element) => Array.from((control as HTMLInputElement).labels ?? []);

/** What labels a single control, as written: aria-labelledby, its <label>s, aria-label, then text around it. */
function labelOf(control: Element, nearby = true): string {
  const own = firstText(
    textById(rootOf(control), control.getAttribute("aria-labelledby")),
    labelsOf(control).map((label) => textOf(label)).join(" "),
    control.getAttribute("aria-label"),
  );
  return own || !nearby ? own : nearbyText(control, new Set([control]));
}

/** A radio's, checkbox's or button's own text, which is one of the group's options. */
function optionLabel(control: Element): string {
  const own = cleanText((control.tagName === "INPUT" ? "" : textOf(control)) || labelOf(control, false));
  if (own) return own;
  const next = control.nextSibling;
  const after = next && next.nodeType === 3 ? cleanText(next.textContent ?? "") : next && next.nodeType === 1 ? cleanText(textOf(next)) : "";
  return after || cleanText((control as HTMLInputElement).value ?? "");
}

/** The closest element holding all of them. */
function commonAncestor(elements: readonly Element[]): Element | null {
  let candidate: Element | null = parentOf(elements[0]);
  while (candidate && !elements.every((element) => candidate!.contains(element))) candidate = parentOf(candidate);
  return candidate;
}

const SETS = "fieldset, [role=radiogroup], [role=group]";

/** The question a group of radios, checkboxes or buttons answers, as written. */
function groupLabel(group: readonly Element[]): string {
  const own = new Set<Element>(group);
  for (const control of group) for (const label of labelsOf(control)) own.add(label);
  const set = group[0].closest(SETS);
  if (set) {
    const legend = set.tagName === "FIELDSET" ? set.querySelector("legend") : null;
    const title = Array.from(set.children).find((child) => child.tagName === "LABEL" && !own.has(child));
    const text = firstText(legend && textOf(legend), textById(rootOf(group[0]), set.getAttribute("aria-labelledby")), set.getAttribute("aria-label"), title && textOf(title, own));
    if (text) return text;
  }
  const container = commonAncestor(group);
  if (!container) return "";
  const inside = textOf(container, own);
  if (cleanText(inside) && cleanText(inside).length <= MAX_LABEL) return inside;
  return nearbyText(container, own);
}

/** The heading of the part of the form it's in: a legend, or the closest heading before it. */
function sectionOf(element: Element): string {
  const legend = element.closest("fieldset")?.querySelector("legend");
  if (legend) return cap(cleanText(textOf(legend)), 120);
  let node: Element | null = element;
  for (let level = 0; node && level < 6; level++, node = parentOf(node)) {
    for (let sibling = node.previousElementSibling, i = 0; sibling && i < 6; sibling = sibling.previousElementSibling, i++) {
      if (/^H[1-4]$/.test(sibling.tagName)) return cap(cleanText(textOf(sibling)), 120);
    }
  }
  return "";
}

const PLACEHOLDER_TEXT = new RegExp("^(-+|\\u2014|select|choose|pick|please select|selecciona|seleccione|elige|escoge|por favor)", "i");

/** Whether a select's option is a placeholder such as "Select…", or can't be chosen. */
const isPlaceholderOption = (option: HTMLOptionElement, index: number) =>
  option.disabled || (option.value === "" && (index === 0 || option.text.trim() === "" || PLACEHOLDER_TEXT.test(option.text.trim())));

/** A select's choices as the scan lists them, each with its option. */
export function selectChoices(select: HTMLSelectElement): { text: string; option: HTMLOptionElement }[] {
  return Array.from(select.options)
    .filter((option, index) => !isPlaceholderOption(option, index))
    .map((option) => ({ text: cap(cleanText(option.text) || option.value, 160), option }));
}

/** A group's choices as the scan lists them: each radio's, checkbox's or button's own text. */
export function groupChoices<T extends Element>(inputs: readonly T[]): { text: string; input: T }[] {
  return inputs.map((input) => ({ text: cap(optionLabel(input), 160), input }));
}

function kindOf(control: Control, groupSize: number): FieldKind | null {
  if (control.tagName === "TEXTAREA") return "textarea";
  if (control.tagName === "SELECT") return "select";
  const input = control as HTMLInputElement;
  const type = (input.getAttribute("type") ?? "text").toLowerCase();
  if (SKIPPED_TYPES.has(type)) return null;
  if (type === "radio") return "radio";
  if (type === "checkbox") return groupSize > 1 ? "checkboxes" : "checkbox";
  if (type === "file") return "file";
  if (input.getAttribute("role") === "combobox" || /^(list|both)$/.test(input.getAttribute("aria-autocomplete") ?? "")) return "combobox";
  if (type === "email" || type === "tel" || type === "url" || type === "number" || type === "date") return type;
  return "text";
}

/** Whether a button or a radio of the site's own is the one chosen. */
export const isPressed = (button: Element) => button.getAttribute("aria-pressed") === "true" || button.getAttribute("aria-checked") === "true";

function hasValue(kind: FieldKind, controls: Control[]): boolean {
  if (kind === "buttons") return controls.some(isPressed);
  // A react-select's input is empty whatever is chosen.
  if (kind === "combobox" && chosenText(controls[0])) return true;
  if (kind === "radio" || kind === "checkbox" || kind === "checkboxes") return controls.some((control) => (control as HTMLInputElement).checked);
  if (kind === "file") return ((controls[0] as HTMLInputElement).files?.length ?? 0) > 0;
  if (kind === "select") {
    const select = controls[0] as HTMLSelectElement;
    const index = select.selectedIndex;
    return index >= 0 && !isPlaceholderOption(select.options[index], index);
  }
  return controls[0].value.trim() !== "";
}

/** Every document to read: the page, its open shadow roots and its frames of the same site. Names the other frames in `frames`. */
export function rootsOf(doc: Document, frames: FrameNote[] = []): (Document | ShadowRoot)[] {
  const roots: (Document | ShadowRoot)[] = [];
  const visit = (root: Document | ShadowRoot, depth: number) => {
    roots.push(root);
    if (depth > 4) return;
    const all = root.querySelectorAll("*");
    if (all.length > 30_000) return;
    all.forEach((element) => {
      if (element.shadowRoot) visit(element.shadowRoot, depth + 1);
      if (element.tagName !== "IFRAME" && element.tagName !== "FRAME") return;
      let inner: Document | null = null;
      try {
        inner = (element as HTMLIFrameElement).contentDocument;
      } catch {
        inner = null;
      }
      if (inner?.body) {
        visit(inner, depth + 1);
        return;
      }
      const src = element.getAttribute("src");
      if (!src) return;
      try {
        const url = new URL(src, doc.baseURI);
        if ((url.protocol === "https:" || url.protocol === "http:") && !JUNK_FRAMES.test(url.href)) frames.push({ host: url.host, url: url.href });
      } catch {
        // Not a link we can offer.
      }
    });
  };
  visit(doc, 0);
  return roots;
}

/** Buttons that do something to the page, not to the form. */
const PAGE_PARTS = "nav, footer, [role=navigation], [role=toolbar], [role=tablist], [role=menubar], [contenteditable=true]";
const MAX_BUTTONS = 6;
/** A rating from 0 to 10, when it says it's one question. */
const MAX_RADIOS = 12;

/**
 * Buttons that send the form or move it on: never pressed, and never an
 * option, whatever group they're in. "Does not apply" is one.
 */
export const isSendButton = (text: string) =>
  !/\b(not|no|n't) (apply|applicable|aplica)\b/i.test(text) &&
  /^\W*next( (step|page|section))?\W*$|\b(submit|send|apply|continue|finish|save|confirm|pay|sign in|log ?in|enviar|envia|env\u00edo|aplicar|solicitar|postular(me)?|inscribir(me|se)?|siguiente|continuar|finalizar|guardar|confirmar|pagar)\b/i.test(text);

/** The buttons that answer one question with `button`: the closest few together with nothing else to fill among them. */
function buttonGroup(button: Element, buttons: readonly Element[]): Element[] {
  const radio = button.getAttribute("role") === "radio";
  const alike = buttons.filter((other) => (other.getAttribute("role") === "radio") === radio);
  const set = radio ? button.closest("[role=radiogroup]") : null;
  let node = set ?? parentOf(button);
  let group: Element[] = [];
  for (let level = 0; node && level < 4 && group.length < 2; level++, node = parentOf(node)) {
    const inside: Element = node;
    group = alike.filter((other) => inside.contains(other));
    if (group.length > 1 && othersSeen(inside, new Set(group)).length > 0) return [];
  }
  return group.length > 1 && group.length <= (set ? MAX_RADIOS : MAX_BUTTONS) ? group : [];
}

/** A radio or checkbox with no name of its own: the boxes of its question, when they're all there is in it. */
function boxesInSet(box: Control, all: readonly Control[]): Control[] {
  const set = box.closest(SETS);
  if (!set) return [box];
  const inside = all.filter((other) => set.contains(other) && !isHidden(other));
  return inside.length > 1 && inside.every((other) => (other.getAttribute("type") ?? "").toLowerCase() === "checkbox" && other.closest(SETS) === set) ? inside : [box];
}

/** A label the site's own styles mark: "_required_1x2y" draws the asterisk. */
const REQUIRED_CLASS = /(^|[\s_-])required([\s_-]|$)/i;

/** Whether the page says the field has to be filled, anywhere it may say so. */
function isRequired(controls: readonly Element[], marked: boolean): boolean {
  if (marked || controls.some((control) => (control as HTMLInputElement).required || control.getAttribute("aria-required") === "true")) return true;
  // A react-select sets it on a second, invisible input.
  if (selectBoxOf(controls[0])?.parentElement?.parentElement?.querySelector("input[required][aria-hidden=true]")) return true;
  // Around it, as far as there's nothing else to fill.
  const own = new Set(controls);
  for (let node = parentOf(controls[0]), level = 0; node && level < 5; node = parentOf(node), level++) {
    if (othersSeen(node, own).length > 0) return false;
    if (node.getAttribute("aria-required") === "true") return true;
    if (Array.from(node.querySelectorAll("label, legend")).some((label) => REQUIRED_CLASS.test(label.getAttribute("class") ?? ""))) return true;
  }
  return false;
}

/** The text of an upload's button, which says nothing about the file. */
const UPLOAD = /^(attach|upload|browse|choose|select|add|adjuntar|subir|examinar|elegir|seleccionar)( (a |your |un )?(file|files|archivo|archivos|fichero))?$/i;

/** A file input's label: its question's when its own is only the button's. */
function fileLabel(input: Element): string {
  const own = labelOf(input);
  return UPLOAD.test(cleanText(own)) && input.closest(SETS) ? firstText(groupLabel([input]), own) : own;
}

/** Reads every fillable field on the page, in the order they appear. */
export function scanDocument(doc: Document): ScanResult {
  const frames: FrameNote[] = [];
  const fields: ScannedField[] = [];
  const controls: Element[][] = [];
  const grouped = new Set<Element>();

  const push = ({ kind, element, members, label, options, ...rest }: Pick<ScannedField, "kind" | "label" | "name" | "options" | "required" | "maxLength"> & { element: Element; members: Element[] }) => {
    fields.push({
      id: `f${fields.length}`,
      kind,
      label: cap(label, MAX_LABEL),
      htmlId: element.id,
      placeholder: cleanText(element.getAttribute("placeholder") ?? ""),
      autocomplete: (element.getAttribute("autocomplete") ?? "").toLowerCase(),
      description: cap(cleanText(textById(rootOf(element), element.getAttribute("aria-describedby"))), MAX_LABEL),
      section: sectionOf(element),
      options: options.slice(0, MAX_OPTIONS),
      multiple: kind === "checkboxes" || (kind === "select" && (element as HTMLSelectElement).multiple) || (kind === "combobox" && Boolean(selectBoxOf(element)?.querySelector('[class*="--is-multi"]'))),
      hasValue: hasValue(kind, members as Control[]),
      accept: kind === "file" ? (element.getAttribute("accept") ?? "") : "",
      ...rest,
    });
    controls.push(members);
  };

  for (const root of rootsOf(doc, frames)) {
    const found = Array.from(root.querySelectorAll(`input, select, textarea, ${CHOICE_BUTTONS}`));
    const buttons = found.filter((element) => element.matches(CHOICE_BUTTONS) && !element.closest(PAGE_PARTS) && !isHidden(element) && !(element as HTMLButtonElement).disabled && element.getAttribute("aria-disabled") !== "true");
    const all = found.filter((element) => !element.matches(CHOICE_BUTTONS)) as Control[];
    for (const element of found) {
      if (fields.length >= MAX_FIELDS) break;
      if (grouped.has(element)) continue;

      if (element.matches(CHOICE_BUTTONS)) {
        const group = buttons.includes(element) ? buttonGroup(element, buttons) : [];
        for (const member of group) grouped.add(member);
        if (group.length === 0 || inCaptcha(element)) continue;
        const options = groupChoices(group).map((choice) => choice.text);
        const { label, required } = readLabel(groupLabel(group));
        if (!label || options.some((option) => !option || isSendButton(option)) || group.some((button) => button.closest("a[href]"))) continue;
        // The site keeps the answer in a hidden input, whose name is the question's.
        const hidden = commonAncestor(group)?.querySelector("input");
        push({ kind: "buttons", element, members: group, label, required: isRequired(group, required), options, name: element.getAttribute("name") || (hidden?.name ?? ""), maxLength: null });
        continue;
      }

      const control = element as Control;
      const input = control as HTMLInputElement;
      const type = (control.getAttribute("type") ?? "").toLowerCase();
      const isChoice = control.tagName === "INPUT" && (type === "radio" || type === "checkbox");
      // Radios and checkboxes with one name in one form are one question; so are the checkboxes of one fieldset.
      const named: Control[] =
        isChoice && input.name
          ? all.filter((other) => other.tagName === "INPUT" && (other.getAttribute("type") ?? "").toLowerCase() === type && (other as HTMLInputElement).name === input.name && (other as HTMLInputElement).form === input.form)
          : [control];
      const group = type === "checkbox" && isChoice && named.length === 1 && !isHidden(control) ? boxesInSet(control, all) : named;
      for (const member of group) grouped.add(member);

      const kind = kindOf(control, group.length);
      if (!kind) continue;
      if (control.disabled || (kind !== "file" && kind !== "combobox" && input.readOnly)) continue;
      if (inCaptcha(control)) continue;
      // File inputs are often hidden behind a button of the site's own; everything else hidden is left alone (honeypots too).
      const visible = group.filter((member) => !isHidden(member));
      if (kind !== "file" && visible.length === 0) continue;
      if (kind !== "file" && control.getAttribute("tabindex") === "-1" && (!isChoice || control.getAttribute("aria-hidden") === "true")) continue;
      const members = kind === "file" ? group : visible;

      const choiceGroup = kind === "radio" || kind === "checkboxes";
      const { label, required } = readLabel(choiceGroup ? groupLabel(members) : kind === "file" ? fileLabel(control) : labelOf(control));
      const options =
        kind === "select"
          ? selectChoices(control as HTMLSelectElement).map((choice) => choice.text)
          : choiceGroup
            ? groupChoices(members).map((choice) => choice.text)
            : [];
      const maxLength = Number(control.getAttribute("maxlength"));
      push({ kind, element, members, label, required: isRequired(members, required), options, name: control.getAttribute("name") ?? "", maxLength: Number.isInteger(maxLength) && maxLength > 0 ? maxLength : null });
    }
  }
  return { fields, controls, frames: dedupeFrames(frames, fields.length) };
}

/**
 * The frames worth naming: an applicant tracking system's always; any other
 * only when the page itself has nothing to fill, since its form may be there.
 */
function dedupeFrames(frames: FrameNote[], fieldCount: number): FrameNote[] {
  const seen = new Set<string>();
  return frames.filter((frame) => {
    if (seen.has(frame.url)) return false;
    seen.add(frame.url);
    return ATS_HOSTS.test(frame.host) || fieldCount === 0;
  });
}

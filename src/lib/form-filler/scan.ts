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

/** Collapses whitespace and drops the marks sites put on required fields. */
function cleanText(text: string): string {
  return text
    .replace(REQUIRED_MARKS, " ")
    .replace(/\((required|obligatorio|obligatoria|requerido)\)/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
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
  cleanText(
    (ids ?? "")
      .split(/\s+/)
      .filter(Boolean)
      .map((id) => {
        const target = root.getElementById(id);
        return target ? textOf(target) || (target.getAttribute("aria-label") ?? "") : "";
      })
      .join(" "),
  );

const rootOf = (element: Element) => element.getRootNode() as Document | ShadowRoot;

/** The element above, crossing out of a shadow root into its host. */
function parentOf(element: Element): Element | null {
  if (element.parentElement) return element.parentElement;
  const root = element.parentNode;
  return root && root.nodeType === 11 && "host" in root ? (root as ShadowRoot).host : null;
}

/** Whether a person can't see it: hidden, display: none or visibility: hidden, on it or above it. */
function isHidden(element: Element): boolean {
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
const controlsIn = (element: Element) => Array.from(element.querySelectorAll("input, select, textarea")).filter((control) => (control as HTMLInputElement).type !== "hidden");

/**
 * Text near a control without a label: its wrapper's text when the wrapper
 * holds nothing else to fill, else the closest text before it.
 */
function nearbyText(start: Element, own: ReadonlySet<Element>): string {
  let node = start;
  for (let level = 0; level < 5; level++) {
    const parent = parentOf(node);
    if (!parent || parent.tagName === "FORM" || parent.tagName === "BODY") break;
    const others = controlsIn(parent).filter((control) => !own.has(control));
    if (others.length === 0) {
      const text = cleanText(textOf(parent, own));
      if (text) return text.length <= 200 ? text : "";
      node = parent;
      continue;
    }
    for (let sibling = node.previousElementSibling, i = 0; sibling && i < 3; sibling = sibling.previousElementSibling, i++) {
      if (controlsIn(sibling).length > 0) break;
      const text = cleanText(textOf(sibling));
      if (text) return text.length <= 200 ? text : "";
    }
    break;
  }
  return "";
}

/** What labels a single control: aria-labelledby, its <label>s, aria-label, then text around it. */
function labelOf(control: Control, nearby = true): string {
  const root = rootOf(control);
  const byIds = textById(root, control.getAttribute("aria-labelledby"));
  if (byIds) return byIds;
  const labels = Array.from(control.labels ?? []);
  const fromLabels = cleanText(labels.map((label) => textOf(label)).join(" "));
  if (fromLabels) return fromLabels;
  const aria = cleanText(control.getAttribute("aria-label") ?? "");
  if (aria) return aria;
  if (!nearby) return "";
  return nearbyText(control, new Set([control]));
}

/** A radio's or checkbox's own text, which is one of the group's options. */
function optionLabel(control: HTMLInputElement): string {
  const own = labelOf(control, false);
  if (own) return own;
  const next = control.nextSibling;
  const after = next && next.nodeType === 3 ? cleanText(next.textContent ?? "") : next && next.nodeType === 1 ? cleanText(textOf(next)) : "";
  return after || cleanText(control.value);
}

/** The closest element holding all of them. */
function commonAncestor(elements: Element[]): Element | null {
  let candidate: Element | null = parentOf(elements[0]);
  while (candidate && !elements.every((element) => candidate!.contains(element))) candidate = parentOf(candidate);
  return candidate;
}

/** The question a group of radios or checkboxes answers. */
function groupLabel(group: HTMLInputElement[]): string {
  const root = rootOf(group[0]);
  const set = group.find((control) => control.closest("fieldset, [role=radiogroup], [role=group]"))?.closest("fieldset, [role=radiogroup], [role=group]");
  if (set) {
    const legend = set.tagName === "FIELDSET" ? set.querySelector("legend") : null;
    const text = (legend && cleanText(textOf(legend))) || textById(root, set.getAttribute("aria-labelledby")) || cleanText(set.getAttribute("aria-label") ?? "");
    if (text) return text;
  }
  const own = new Set<Element>(group);
  for (const control of group) for (const label of Array.from(control.labels ?? [])) own.add(label);
  const container = commonAncestor(group);
  if (!container) return "";
  const inside = cleanText(textOf(container, own));
  if (inside && inside.length <= MAX_LABEL) return inside;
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

/** A group's choices as the scan lists them: each radio's or checkbox's own text. */
export function groupChoices(inputs: readonly HTMLInputElement[]): { text: string; input: HTMLInputElement }[] {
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

function hasValue(kind: FieldKind, controls: Control[]): boolean {
  if (kind === "radio" || kind === "checkbox" || kind === "checkboxes") return controls.some((control) => (control as HTMLInputElement).checked);
  if (kind === "file") return ((controls[0] as HTMLInputElement).files?.length ?? 0) > 0;
  if (kind === "select") {
    const select = controls[0] as HTMLSelectElement;
    const index = select.selectedIndex;
    return index >= 0 && !isPlaceholderOption(select.options[index], index);
  }
  return controls[0].value.trim() !== "";
}

/** Every document to read: the page, its open shadow roots and its frames of the same site. */
function collectRoots(doc: Document, frames: FrameNote[]): (Document | ShadowRoot)[] {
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

/** Reads every fillable field on the page, in the order they appear. */
export function scanDocument(doc: Document): ScanResult {
  const frames: FrameNote[] = [];
  const fields: ScannedField[] = [];
  const controls: Element[][] = [];
  const grouped = new Set<Element>();

  for (const root of collectRoots(doc, frames)) {
    const all = Array.from(root.querySelectorAll("input, select, textarea")) as Control[];
    for (const control of all) {
      if (fields.length >= MAX_FIELDS) break;
      if (grouped.has(control)) continue;
      const input = control as HTMLInputElement;
      const type = (control.getAttribute("type") ?? "").toLowerCase();
      const isChoice = control.tagName === "INPUT" && (type === "radio" || type === "checkbox");
      // Radios and checkboxes with one name in one form are one question.
      const group: Control[] =
        isChoice && input.name
          ? all.filter((other) => other.tagName === "INPUT" && (other.getAttribute("type") ?? "").toLowerCase() === type && (other as HTMLInputElement).name === input.name && (other as HTMLInputElement).form === input.form)
          : [control];
      for (const member of group) grouped.add(member);

      const kind = kindOf(control, group.length);
      if (!kind) continue;
      if (control.disabled || (kind !== "file" && (control as HTMLInputElement).readOnly)) continue;
      if (inCaptcha(control)) continue;
      // File inputs are often hidden behind a button of the site's own; everything else hidden is left alone (honeypots too).
      const visible = group.filter((member) => !isHidden(member));
      if (kind !== "file" && visible.length === 0) continue;
      if (kind !== "file" && !isChoice && control.getAttribute("tabindex") === "-1") continue;
      const members = kind === "file" ? group : visible;

      const choiceGroup = kind === "radio" || kind === "checkboxes";
      const label = cap(choiceGroup ? groupLabel(members as HTMLInputElement[]) : labelOf(control), MAX_LABEL);
      const options =
        kind === "select"
          ? selectChoices(control as HTMLSelectElement).map((choice) => choice.text)
          : choiceGroup
            ? groupChoices(members as HTMLInputElement[]).map((choice) => choice.text)
            : [];
      const maxLength = Number(control.getAttribute("maxlength"));

      fields.push({
        id: `f${fields.length}`,
        kind,
        label,
        name: control.getAttribute("name") ?? "",
        htmlId: control.id ?? "",
        placeholder: cleanText(control.getAttribute("placeholder") ?? ""),
        autocomplete: (control.getAttribute("autocomplete") ?? "").toLowerCase(),
        description: cap(textById(rootOf(control), control.getAttribute("aria-describedby")), MAX_LABEL),
        section: sectionOf(control),
        options: options.slice(0, MAX_OPTIONS),
        required: control.required || control.getAttribute("aria-required") === "true",
        multiple: kind === "checkboxes" || (kind === "select" && (control as HTMLSelectElement).multiple),
        hasValue: hasValue(kind, members as Control[]),
        maxLength: Number.isInteger(maxLength) && maxLength > 0 ? maxLength : null,
        accept: kind === "file" ? (control.getAttribute("accept") ?? "") : "",
      });
      controls.push(members);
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

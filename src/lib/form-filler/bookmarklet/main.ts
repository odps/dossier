import { attachFile, clearHighlights, fillField, highlight, type Highlight } from "../fill";
import { scanDocument, type ScanResult } from "../scan";
import { FILL_WINDOW_NAME, PROTOCOL, PROTOCOL_VERSION, type DossierMessage, type FillResult, type PageMessage } from "../types";
import { createPanel, type NeedsYou } from "./panel";

// (Xperia fork) The "Fill with Dossier" bookmarklet, built into one
// self-contained script by scripts/build-bookmarklet.ts. The link Dossier
// shows wraps it with the Dossier address and this install's key:
//
//   javascript:(()=>{const DOSSIER_FILL={origin:"https://…",key:"…"};<this script>})()
//
// It reads the form, opens Dossier's /fill window and talks to it with
// postMessage, only ever with the Dossier address it was made with. It
// fills nothing until the user clicks Fill there, and never submits.

declare const DOSSIER_FILL: { origin: string; key: string };

const SLOT = "__dossierFillStop";
const NO_ANSWER_MS = 20_000;

/** The message, if it's this protocol's and well formed enough to act on. */
function readMessage(data: unknown): DossierMessage | null {
  if (!data || typeof data !== "object") return null;
  const message = data as Partial<DossierMessage>;
  if (message.p !== PROTOCOL || message.v !== PROTOCOL_VERSION) return null;
  if (message.type === "hello" || message.type === "rescan") return message as DossierMessage;
  if (message.type === "fill") {
    const fill = message as Extract<DossierMessage, { type: "fill" }>;
    if (Array.isArray(fill.values) && Array.isArray(fill.files) && Array.isArray(fill.unanswered)) return fill;
  }
  return null;
}

/** Fills what the user approved, outlines every field it touched, and says what needs them. */
async function applyFill(scan: ScanResult, message: Extract<DossierMessage, { type: "fill" }>): Promise<{ results: FillResult[]; needsYou: NeedsYou[]; filled: number }> {
  const index = new Map(scan.fields.map((field, position) => [field.id, position]));
  const results: FillResult[] = [];
  const needsYou: NeedsYou[] = [];
  let filled = 0;

  const mark = (id: string, state: Highlight, why: string) => {
    const position = index.get(id);
    if (position === undefined) return;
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

  for (const value of message.values) {
    const position = index.get(value.id);
    if (position === undefined || typeof value.value !== "string") continue;
    const result = await fillField(scan.fields[position].kind, scan.controls[position], value);
    results.push(result);
    if (!result.ok) mark(value.id, "empty", result.why ?? "Fill this in yourself.");
    else if (value.review) mark(value.id, "review", "Filled: check it.");
    else mark(value.id, "filled", "");
  }
  for (const file of message.files) {
    const position = index.get(file.id);
    if (position === undefined || !(file.data instanceof ArrayBuffer)) continue;
    const result = attachFile(scan.controls[position], file);
    results.push(result);
    if (!result.ok) mark(file.id, "empty", result.why ?? "Attach it yourself.");
    else if (file.review) mark(file.id, "review", "Attached: check it's the right file.");
    else mark(file.id, "filled", "");
  }
  for (const { id } of message.unanswered) mark(id, "empty", "Dossier had no answer: fill it in yourself.");
  return { results, needsYou, filled };
}

function run() {
  const { origin, key } = DOSSIER_FILL;
  const slots = window as unknown as Record<string, (() => void) | undefined>;
  // Clicked again: start over, with a fresh read of the page.
  slots[SLOT]?.();

  const panel = createPanel(document);
  let scan = scanDocument(document);
  let popup: Window | null = null;
  let answered = false;

  const send = (message: PageMessage) => popup?.postMessage(message, origin);

  const onMessage = async (event: MessageEvent) => {
    // Only Dossier's window, at the address this bookmarklet was made for.
    if (event.origin !== origin || !popup || event.source !== popup) return;
    const message = readMessage(event.data);
    if (!message) return;
    answered = true;
    if (message.type === "fill") {
      const { results, needsYou, filled } = await applyFill(scan, message);
      send({ p: PROTOCOL, v: PROTOCOL_VERSION, type: "filled", results });
      panel.status(
        needsYou.length > 0
          ? `Filled ${filled} field${filled === 1 ? "" : "s"} (green). ${needsYou.length} need${needsYou.length === 1 ? "s" : ""} you (amber):`
          : `Filled ${filled} field${filled === 1 ? "" : "s"} (green). Check them before you submit.`,
      );
      panel.needsYou(needsYou);
      return;
    }
    if (message.type === "rescan") {
      clearHighlights(document);
      scan = scanDocument(document);
    }
    send({
      p: PROTOCOL,
      v: PROTOCOL_VERSION,
      type: "form",
      key,
      page: { url: location.href, title: document.title, lang: document.documentElement.lang || navigator.language || "" },
      fields: scan.fields,
      frames: scan.frames,
    });
    panel.status(
      scan.fields.length > 0
        ? `Found ${scan.fields.length} field${scan.fields.length === 1 ? "" : "s"}. Choose what to fill in the Dossier window.`
        : "Found nothing to fill on this page.",
      scan.fields.length === 0,
    );
    panel.frames(scan.frames);
  };

  window.addEventListener("message", onMessage);
  panel.onClear(() => clearHighlights(document));
  slots[SLOT] = () => {
    window.removeEventListener("message", onMessage);
    panel.remove();
    clearHighlights(document);
  };

  popup = window.open(`${origin}/fill?from=${encodeURIComponent(location.origin)}`, FILL_WINDOW_NAME, "popup,width=560,height=820");
  if (!popup) {
    panel.status("Your browser blocked Dossier's window. Allow pop-ups for this site, then click the bookmarklet again.", true);
    return;
  }
  setTimeout(() => {
    if (!answered) panel.status("No answer from Dossier yet. Sign in there if it asks; if it says it isn't linked to this page, click the bookmarklet again.", true);
  }, NO_ANSWER_MS);
}

run();

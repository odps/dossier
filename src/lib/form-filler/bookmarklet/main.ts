import { clearHighlights } from "../fill";
import { forbiddenFillHost } from "../origin";
import { scanDocument } from "../scan";
import { BOOKMARKLET_BUILD, FILL_WINDOW_NAME, PROTOCOL, PROTOCOL_VERSION, type DossierMessage, type PageMessage } from "../types";
import { applyFill } from "./apply";
import { createPanel } from "./panel";

// (Xperia fork) The "Fill with Dossier" bookmarklet, built into one
// self-contained script by scripts/build-bookmarklet.ts. The link Dossier
// shows wraps it with the Dossier address and this install's key:
//
//   javascript:(()=>{const DOSSIER_FILL={origin:"https://…",key:"…"};<this script>})()
//
// It reads the form, opens Dossier's /fill window and talks to it with
// postMessage, only ever with the Dossier address it was made with. It
// fills nothing until that window says so, and never submits. On the sites
// whose terms forbid automation (origin.ts) it does nothing at all.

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

function run() {
  const { origin, key } = DOSSIER_FILL;
  const slots = window as unknown as Record<string, (() => void) | undefined>;
  // Clicked again: start over, with a fresh read of the page.
  slots[SLOT]?.();

  const panel = createPanel(document);
  if (forbiddenFillHost(location.hostname)) {
    slots[SLOT] = () => panel.remove();
    panel.status(`Dossier doesn't fill forms on ${location.hostname}: its terms forbid it. You can copy your answers instead, or apply on the company's own site.`, true);
    panel.link("Open your answers to copy", `${origin}/fill`);
    return;
  }

  let scan = scanDocument(document);
  let popup: Window | null = null;
  let answered = false;
  let filling = false;
  let stopped = false;

  const send = (message: PageMessage) => popup?.postMessage(message, origin);

  const onMessage = async (event: MessageEvent) => {
    // Only Dossier's window, at the address this bookmarklet was made for.
    if (event.origin !== origin || !popup || event.source !== popup) return;
    const message = readMessage(event.data);
    if (!message) return;
    answered = true;
    if (message.type !== "hello" && filling) {
      panel.status("Still filling: wait until it's done, then try again.");
      return;
    }
    if (message.type === "fill") {
      filling = true;
      panel.status("Filling\u2026");
      const done = await applyFill(scan, message, document, () => stopped).catch(() => null);
      filling = false;
      if (stopped) return;
      if (!done) {
        send({ p: PROTOCOL, v: PROTOCOL_VERSION, type: "filled", results: [] });
        panel.status("Something on this page got in the way: check every field, and fill in the rest yourself.", true);
        return;
      }
      const { results, needsYou, filled } = done;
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
      build: BOOKMARKLET_BUILD,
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
    stopped = true;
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

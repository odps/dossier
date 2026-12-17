import type { FrameNote } from "../types";

// (Xperia fork) The bookmarklet's small panel on the career site: what it
// did and which fields need the user. Built with DOM calls and CSSOM styles
// only, in a closed shadow root, so neither the site's CSS nor its Content
// Security Policy (which may refuse <style> and innerHTML) gets in the way.

export type NeedsYou = { label: string; why: string; focus: () => void };

export type Panel = {
  status: (text: string, warning?: boolean) => void;
  /** A link under the status, opened in a tab of its own. */
  link: (text: string, href: string) => void;
  frames: (frames: FrameNote[]) => void;
  needsYou: (items: NeedsYou[]) => void;
  onClear: (handler: () => void) => void;
  remove: () => void;
};

type Styles = Record<string, string>;

function make<K extends keyof HTMLElementTagNameMap>(doc: Document, tag: K, styles: Styles, text?: string): HTMLElementTagNameMap[K] {
  const element = doc.createElement(tag);
  for (const [property, value] of Object.entries(styles)) element.style.setProperty(property, value);
  if (text !== undefined) element.textContent = text;
  return element;
}

const BUTTON: Styles = {
  font: "inherit",
  "font-size": "13px",
  color: "#1b1b1b",
  background: "#f3f3f1",
  border: "1px solid #c9c9c4",
  "border-radius": "6px",
  padding: "4px 10px",
  cursor: "pointer",
};

function linkTo(doc: Document, text: string, href: string): HTMLAnchorElement {
  const link = make(doc, "a", { color: "#0b57d0", "word-break": "break-word", display: "block" }, text);
  link.href = href;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  return link;
}

export function createPanel(doc: Document): Panel {
  const host = make(doc, "div", { all: "initial", position: "fixed", right: "16px", bottom: "16px", "z-index": "2147483647" });
  const root = host.attachShadow ? host.attachShadow({ mode: "closed" }) : host;
  const box = make(doc, "div", {
    "box-sizing": "border-box",
    width: "min(340px, calc(100vw - 32px))",
    "max-height": "60vh",
    overflow: "auto",
    background: "#ffffff",
    color: "#1b1b1b",
    border: "1px solid #c9c9c4",
    "border-radius": "10px",
    "box-shadow": "0 8px 28px rgba(0,0,0,.18)",
    padding: "12px 14px",
    font: "14px/1.45 system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
  });
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-label", "Fill with Dossier");

  const head = make(doc, "div", { display: "flex", "align-items": "center", "justify-content": "space-between", gap: "8px", "margin-bottom": "6px" });
  head.append(make(doc, "strong", { "font-size": "14px" }, "Fill with Dossier"));
  const close = make(doc, "button", { ...BUTTON, padding: "0 8px" }, "×");
  close.setAttribute("aria-label", "Close");
  head.append(close);

  const status = make(doc, "p", { margin: "0 0 8px" }, "Opening Dossier…");
  status.setAttribute("role", "status");
  const frameBox = make(doc, "div", { display: "none", margin: "0 0 8px" });
  const list = make(doc, "ul", { margin: "0 0 8px", padding: "0", "list-style": "none", display: "none" });
  const foot = make(doc, "div", { display: "flex", "align-items": "center", "justify-content": "space-between", gap: "8px", "font-size": "12px", color: "#5c5c57" });
  const note = make(doc, "span", {}, "Dossier never submits: review the form, then send it yourself.");
  const clear = make(doc, "button", { ...BUTTON, display: "none" }, "Clear outlines");
  foot.append(note, clear);
  box.append(head, status, frameBox, list, foot);
  root.append(box);
  doc.body.append(host);

  let clearHandler = () => {};
  clear.addEventListener("click", () => clearHandler());
  close.addEventListener("click", () => host.remove());

  return {
    status(text, warning = false) {
      status.textContent = text;
      status.style.setProperty("color", warning ? "#8a3b00" : "#1b1b1b");
    },
    link(text, href) {
      frameBox.textContent = "";
      frameBox.style.setProperty("display", "block");
      frameBox.append(linkTo(doc, text, href));
    },
    frames(frames) {
      frameBox.textContent = "";
      if (frames.length === 0) {
        frameBox.style.setProperty("display", "none");
        return;
      }
      frameBox.style.setProperty("display", "block");
      frameBox.append(make(doc, "p", { margin: "0 0 4px" }, "Part of this form is in a frame from another site, which the bookmarklet can't reach. Open it in its own tab and click the bookmarklet there:"));
      for (const frame of frames.slice(0, 3)) frameBox.append(linkTo(doc, `Open the form on ${frame.host}`, frame.url));
    },
    needsYou(items) {
      list.textContent = "";
      list.style.setProperty("display", items.length > 0 ? "block" : "none");
      clear.style.setProperty("display", "inline-block");
      for (const item of items.slice(0, 40)) {
        const row = make(doc, "li", { margin: "0 0 4px" });
        const button = make(doc, "button", { ...BUTTON, "text-align": "left", width: "100%", background: "#fff7ec", "border-color": "#e5b57a" });
        button.append(make(doc, "span", { display: "block", "font-weight": "600" }, item.label || "A field without a label"), make(doc, "span", { display: "block", "font-size": "12px", color: "#5c5c57" }, item.why));
        button.addEventListener("click", item.focus);
        row.append(button);
        list.append(row);
      }
    },
    onClear(handler) {
      clearHandler = handler;
    },
    remove() {
      host.remove();
    },
  };
}

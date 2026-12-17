import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { bookmarkletHref } from "./bookmarklet";
import { GREENHOUSE } from "./forms.test-data";
import { FILL_WINDOW_NAME, PROTOCOL, PROTOCOL_VERSION, type ScannedField } from "./types";

// (Xperia fork) The built bookmarklet itself, run on a sample Greenhouse
// form: it opens Dossier's window, answers only that window at Dossier's
// address, and fills only when told to, never submitting.

const DOSSIER = "https://dossier.example:8443";
const KEY = "test-key";

let popup: Window;
let sent: unknown[];

/** Runs the bookmarklet as a click on the bookmark would. */
function click() {
  const href = bookmarkletHref(DOSSIER, KEY);
  new Function(decodeURIComponent(href.slice("javascript:".length)))();
}

/** A message to the page, as if from `source` at `origin`. */
function post(data: unknown, { origin = DOSSIER, source = popup }: { origin?: string; source?: Window } = {}) {
  window.dispatchEvent(new MessageEvent("message", { data, origin, source }));
}

const lastSent = () => sent.at(-1) as { type: string; key?: string; fields?: ScannedField[]; results?: { id: string; ok: boolean }[] };

beforeEach(() => {
  document.body.innerHTML = GREENHOUSE;
  // Dossier's window: a frame's window stands in for it, with its postMessage watched.
  const frame = document.createElement("iframe");
  document.documentElement.append(frame);
  popup = frame.contentWindow!;
  sent = [];
  popup.postMessage = ((message: unknown, origin: string) => {
    expect(origin).toBe(DOSSIER);
    sent.push(message);
  }) as Window["postMessage"];
  vi.spyOn(window, "open").mockReturnValue(popup);
});

afterEach(() => {
  vi.restoreAllMocks();
  document.documentElement.querySelectorAll("iframe").forEach((frame) => frame.remove());
  document.body.innerHTML = "";
});

describe("the bookmarklet", () => {
  it("opens Dossier's window for this site, and sends the form only when that window asks", () => {
    click();
    expect(window.open).toHaveBeenCalledWith(`${DOSSIER}/fill?from=${encodeURIComponent(location.origin)}`, FILL_WINDOW_NAME, expect.stringContaining("popup"));
    expect(sent).toEqual([]);

    // Another site, or another window at Dossier's address, gets nothing.
    post({ p: PROTOCOL, v: PROTOCOL_VERSION, type: "hello" }, { origin: "https://evil.example" });
    post({ p: PROTOCOL, v: PROTOCOL_VERSION, type: "hello" }, { source: window });
    post({ p: "other", v: PROTOCOL_VERSION, type: "hello" });
    expect(sent).toEqual([]);

    post({ p: PROTOCOL, v: PROTOCOL_VERSION, type: "hello" });
    expect(lastSent()).toMatchObject({ type: "form", key: KEY, page: { url: location.href } });
    expect(lastSent().fields!.map((field) => field.label)).toContain("First Name");
  });

  it("fills what Dossier's window sends, outlines it, reports back, and never submits", async () => {
    const submitted = vi.fn((event: Event) => event.preventDefault());
    document.querySelector("form")!.addEventListener("submit", submitted);
    click();
    post({ p: PROTOCOL, v: PROTOCOL_VERSION, type: "hello" });
    const fields = lastSent().fields!;
    const id = (label: string) => fields.find((field) => field.label === label)!.id;

    post({
      p: PROTOCOL,
      v: PROTOCOL_VERSION,
      type: "fill",
      values: [
        { id: id("First Name"), value: "Ada", review: false },
        { id: id("Are you legally authorized to work in Spain?"), value: "Yes", review: true },
        { id: "f999", value: "ignored", review: false },
      ],
      files: [],
      unanswered: [{ id: id("Why do you want to work at Acme?") }],
    });
    await vi.waitFor(() => expect(lastSent().type).toBe("filled"));

    expect((document.getElementById("first_name") as HTMLInputElement).value).toBe("Ada");
    expect((document.getElementById("q4") as HTMLSelectElement).selectedOptions[0].text).toBe("Yes");
    expect(document.getElementById("first_name")!.getAttribute("data-dossier-fill")).toBe("filled");
    expect(document.getElementById("q4")!.getAttribute("data-dossier-fill")).toBe("review");
    expect(document.getElementById("q6")!.getAttribute("data-dossier-fill")).toBe("empty");
    expect(lastSent()).toMatchObject({ type: "filled", results: [{ id: id("First Name"), ok: true }, { ok: true }] });
    expect(submitted).not.toHaveBeenCalled();
  });

  it("ignores a fill from anywhere but Dossier's window", async () => {
    click();
    post({ p: PROTOCOL, v: PROTOCOL_VERSION, type: "hello" });
    post({ p: PROTOCOL, v: PROTOCOL_VERSION, type: "fill", values: [{ id: "f0", value: "Mallory", review: false }], files: [], unanswered: [] }, { origin: "https://evil.example" });
    await new Promise((done) => setTimeout(done));
    expect((document.getElementById("first_name") as HTMLInputElement).value).toBe("");
  });

  it("says so when the browser blocks the window", () => {
    vi.mocked(window.open).mockReturnValue(null);
    click();
    expect(sent).toEqual([]);
  });

  it("starts over when clicked again, and reads the page again when asked", () => {
    click();
    click();
    post({ p: PROTOCOL, v: PROTOCOL_VERSION, type: "hello" });
    // One listener: the first click's was removed.
    expect(sent).toHaveLength(1);
    document.querySelector("form")!.insertAdjacentHTML("beforeend", `<label for="extra">Middle step</label><input id="extra">`);
    post({ p: PROTOCOL, v: PROTOCOL_VERSION, type: "rescan" });
    expect(lastSent().fields!.map((field) => field.label)).toContain("Middle step");
  });
});

import { afterEach, describe, expect, it, vi } from "vitest";

import { applyFill, type FillMessage } from "./bookmarklet/apply";
import { attachFile, checkField, fillField, withSubmitGuard } from "./fill";
import { ASHBY_REAL } from "./forms.test-data";
import { isSendButton, scanDocument } from "./scan";
import { PROTOCOL, PROTOCOL_VERSION, type FillValue } from "./types";

// (Xperia fork) Filling without ever sending, and without calling filled
// what the page didn't take.

const value = (text: string, more: Partial<FillValue> = {}): FillValue => ({ id: "f0", value: text, review: false, ...more });
const message = (values: FillValue[], more: Partial<FillMessage> = {}): FillMessage => ({ p: PROTOCOL, v: PROTOCOL_VERSION, type: "fill", values, files: [], unanswered: [], ...more });
const element = <T extends Element = HTMLInputElement>(selector: string) => document.querySelector<T>(selector)!;

/** Buttons that show which of them is pressed, as Ashby's do. */
function pressable(root: ParentNode) {
  const buttons = Array.from(root.querySelectorAll("button[aria-pressed]"));
  for (const button of buttons)
    button.addEventListener("click", () => {
      const was = button.getAttribute("aria-pressed") === "true";
      for (const other of buttons) other.setAttribute("aria-pressed", "false");
      button.setAttribute("aria-pressed", String(!was));
    });
}

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

describe("the submit guard", () => {
  it("stops every way a form is sent while filling, and gives all of them back after", async () => {
    document.body.innerHTML = `<form><input name="a"><button>Yes</button></form>`;
    const form = element<HTMLFormElement>("form");
    const heard = vi.fn((event: Event) => event.preventDefault());
    form.addEventListener("submit", heard);
    const direct = vi.spyOn(HTMLFormElement.prototype, "submit").mockImplementation(() => {});

    await withSubmitGuard(document, async () => {
      element("button").click();
      form.requestSubmit();
      form.submit();
      await Promise.resolve();
      element("button").click();
    });
    expect(heard).not.toHaveBeenCalled();
    expect(direct).not.toHaveBeenCalled();

    // The user's own turn.
    element("button").click();
    expect(heard).toHaveBeenCalledTimes(1);
    form.submit();
    expect(direct).toHaveBeenCalledTimes(1);
  });

  it("gives them back when filling fails, and returns what it returns", async () => {
    const own = Object.getOwnPropertyDescriptor(HTMLFormElement.prototype, "submit");
    document.body.innerHTML = `<form><button>Send</button></form>`;
    const heard = vi.fn((event: Event) => event.preventDefault());
    element("form").addEventListener("submit", heard);
    await expect(withSubmitGuard(document, () => Promise.reject(new Error("broken")))).rejects.toThrow("broken");
    await expect(
      withSubmitGuard(document, () => {
        throw new Error("at once");
      }),
    ).rejects.toThrow("at once");
    expect(await withSubmitGuard(document, () => Promise.resolve(7))).toBe(7);
    expect(Object.getOwnPropertyDescriptor(HTMLFormElement.prototype, "submit")).toEqual(own);
    element("button").click();
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it("stops what the page sends right after a change", async () => {
    document.body.innerHTML = `<form><select><option>a</option><option>b</option></select></form>`;
    const form = element<HTMLFormElement>("form");
    const heard = vi.fn((event: Event) => event.preventDefault());
    form.addEventListener("submit", heard);
    element("select").addEventListener("change", () => setTimeout(() => form.requestSubmit()));
    await withSubmitGuard(document, () => fillField("select", [element("select")], value("b")));
    expect(heard).not.toHaveBeenCalled();
  });

  it("covers frames of the same site and shadow roots", async () => {
    document.body.innerHTML = `<iframe></iframe><div id="host"></div>`;
    const inner = element<HTMLIFrameElement>("iframe").contentDocument!;
    const shadow = element("#host").attachShadow({ mode: "open" });
    for (const root of [inner.body, shadow]) root.innerHTML = `<form><button>Yes</button></form>`;
    const heard = vi.fn((event: Event) => event.preventDefault());
    for (const root of [inner, shadow]) root.querySelector("form")!.addEventListener("submit", heard);
    const press = () => [inner, shadow].forEach((root) => root.querySelector("button")!.click());
    await withSubmitGuard(document, () => Promise.resolve(press()));
    expect(heard).not.toHaveBeenCalled();
    press();
    expect(heard).toHaveBeenCalledTimes(2);
  });

  it("gives the page its submit back when two fills overlap, whichever ends first", async () => {
    // The bookmarklet clicked again starts a second fill (another copy of the script) before the first one stops.
    const own = Object.getOwnPropertyDescriptor(HTMLFormElement.prototype, "submit");
    for (const firstEndsFirst of [true, false]) {
      let endFirst!: () => void;
      let endSecond!: () => void;
      const first = withSubmitGuard(document, () => new Promise<void>((done) => (endFirst = done)));
      const second = withSubmitGuard(document, () => new Promise<void>((done) => (endSecond = done)));
      if (firstEndsFirst) {
        endFirst();
        await first;
        expect(Object.getOwnPropertyDescriptor(HTMLFormElement.prototype, "submit")).not.toEqual(own);
        endSecond();
        await second;
      } else {
        endSecond();
        await second;
        endFirst();
        await first;
      }
      expect(Object.getOwnPropertyDescriptor(HTMLFormElement.prototype, "submit"), String(firstEndsFirst)).toEqual(own);
    }
  });

  it("leaves a submit the page replaced meanwhile as the page left it", async () => {
    const own = Object.getOwnPropertyDescriptor(HTMLFormElement.prototype, "submit")!;
    const theirs = () => {};
    await withSubmitGuard(document, () => Promise.resolve(Object.defineProperty(HTMLFormElement.prototype, "submit", { ...own, value: theirs })));
    expect(Object.getOwnPropertyDescriptor(HTMLFormElement.prototype, "submit")?.value).toBe(theirs);
    Object.defineProperty(HTMLFormElement.prototype, "submit", own);
  });
});

describe("buttons that answer", () => {
  it("presses the one that says it, inside a form too, and reads that it's pressed", async () => {
    document.body.innerHTML = `<form>${ASHBY_REAL}</form>`;
    pressable(element("[data-field-path=q1]"));
    const submitted = vi.fn((event: Event) => event.preventDefault());
    element("form").addEventListener("submit", submitted);
    const scan = scanDocument(document);
    const id = scan.fields.find((field) => field.kind === "buttons")!.id;

    const done = await applyFill(scan, message([value("Yes", { id })]), document);
    expect(done).toMatchObject({ results: [{ id, ok: true }], needsYou: [], filled: 1 });
    expect(element("[data-option=yes]").getAttribute("aria-pressed")).toBe("true");
    expect(element(".ashby-application-form-input-yesno").getAttribute("data-dossier-fill")).toBe("filled");
    // Again: it stays pressed.
    await applyFill(scan, message([value("Yes", { id })]), document);
    expect(element("[data-option=yes]").getAttribute("aria-pressed")).toBe("true");
    expect(submitted).not.toHaveBeenCalled();
  });

  it("isn't green when the page doesn't press it", async () => {
    document.body.innerHTML = `<div><p>Remote?</p><button aria-pressed="false">Yes</button><button aria-pressed="false">No</button></div>`;
    const done = await applyFill(scanDocument(document), message([value("Yes")]), document);
    expect(done.filled).toBe(0);
    expect(done.needsYou).toMatchObject([{ label: "Remote?" }]);
    expect(done.results).toEqual([{ id: "f0", ok: false, why: expect.stringContaining("didn't take it") }]);
  });

  it("never presses one that sends the form or moves it on", async () => {
    for (const text of ["Submit", "Submit application", "Apply now", "Next", "Next step", "Continue", "Enviar", "Enviar candidatura", "Siguiente", "Continuar", "Guardar y seguir", "Inscribirme"]) expect(isSendButton(text), text).toBe(true);
    for (const text of ["Yes", "No", "Does not apply", "No aplica", "Next month", "Immediately"]) expect(isSendButton(text), text).toBe(false);
    document.body.innerHTML = `<button aria-pressed="false">Yes</button><button aria-pressed="false">Submit</button>`;
    const buttons = Array.from(document.querySelectorAll("button"));
    const clicked = vi.fn();
    document.body.addEventListener("click", clicked, { once: true });
    expect(await fillField("buttons", buttons, value("Submit"))).toMatchObject({ ok: false });
    expect(await fillField("buttons", buttons, value("Maybe"))).toEqual({ id: "f0", ok: false, why: "That option isn't there." });
    expect(clicked).not.toHaveBeenCalled();
  });
});

describe("what isn't green", () => {
  it("a box or radio the page doesn't let be ticked", async () => {
    document.body.innerHTML = `<input type="checkbox" id="c"><label><input type="radio" name="r" id="y"> Yes</label>`;
    for (const input of document.querySelectorAll("input")) input.addEventListener("click", (event) => event.preventDefault());
    // Forced, so the page may not know.
    expect(await fillField("checkbox", [element("#c")], value("true"))).toEqual({ id: "f0", ok: true, why: "The page may not have taken it: check it." });
    expect(await fillField("radio", [element("#y")], value("Yes"))).toMatchObject({ ok: true, why: expect.any(String) });
  });

  it("an option that another one can be taken for", async () => {
    document.body.innerHTML = `<select id="s"><option value="">Select</option><option value="1">&lt; 3 years</option><option value="2">&gt; 3 years</option><option value="3">C</option><option value="3">C#</option></select>`;
    const select = element<HTMLSelectElement>("#s");
    await fillField("select", [select], value("> 3 years"));
    expect(select.selectedOptions[0].text).toBe("> 3 years");
    // Two options with one value: the one asked for.
    expect(await fillField("select", [select], value("C#"))).toEqual({ id: "f0", ok: true });
    expect(select.selectedOptions[0].text).toBe("C#");
    expect(await fillField("select", [select], value("3 years"))).toMatchObject({ ok: false });
  });

  it("a list that had only some of them", async () => {
    document.body.innerHTML = `<select multiple><option>Go</option><option>Rust</option></select><label><input type="checkbox"> Go</label><label><input type="checkbox"> Rust</label>`;
    const boxes = Array.from(document.querySelectorAll("input"));
    const several = value("Go, C", { values: ["Go", "C"] });
    expect(await fillField("select", [element("select")], several)).toMatchObject({ ok: true, why: "Some of the options aren't there: check it." });
    expect(await fillField("checkboxes", boxes, several)).toMatchObject({ ok: true, why: "Some of the options aren't there: check it." });
    expect(await fillField("checkboxes", boxes, value("", { values: ["C"] }))).toMatchObject({ ok: false });
  });

  it("a value the page refuses, rewrites, takes back or redraws", async () => {
    document.body.innerHTML = ["number", "text", "text", "text", "tel"].map((type, index) => `<label for="i${index}">Field ${index}</label><input id="i${index}" type="${type}">`).join("");
    const [, rewritten, emptied, redrawn, masked] = Array.from(document.querySelectorAll("input"));
    rewritten.addEventListener("change", () => (rewritten.value = "SOMETHING ELSE"));
    emptied.addEventListener("change", () => setTimeout(() => (emptied.value = ""), 50));
    redrawn.addEventListener("change", () => setTimeout(() => redrawn.replaceWith(document.createElement("input")), 50));
    masked.addEventListener("change", () => (masked.value = "600 00 00-00"));
    const scan = scanDocument(document);
    const values = ["a lot", "Ada", "Ada", "Ada", "600000000"].map((text, index) => value(text, { id: `f${index}` }));
    const done = await applyFill(scan, message(values), document);
    expect(done.results).toEqual([
      { id: "f0", ok: false, why: "The page refused the value." },
      { id: "f1", ok: true, why: "The page changed it: check it." },
      { id: "f2", ok: false, why: "The page took it back: fill this in yourself." },
      { id: "f3", ok: true, why: "The page redrew this field: check it." },
      // Only spaces and dashes: the same number.
      { id: "f4", ok: true },
    ]);
    expect(done.filled).toBe(1);
    expect(done.needsYou.map((item) => item.label)).toEqual(["Field 0", "Field 1", "Field 2", "Field 3"]);
    expect(rewritten.getAttribute("data-dossier-fill")).toBe("review");
    expect(emptied.getAttribute("data-dossier-fill")).toBe("empty");
    expect(masked.getAttribute("data-dossier-fill")).toBe("filled");
  });

  it("looks again at every kind of field", () => {
    document.body.innerHTML = `<select id="s"><option>a</option><option>b</option></select><input type="checkbox" id="c" checked><label><input type="radio" id="r"> Yes</label><button aria-pressed="true">Yes</button>`;
    expect(checkField("select", [element("#s")], value("a"))).toBeNull();
    expect(checkField("select", [element("#s")], value("b"))).toMatchObject({ ok: false });
    expect(checkField("checkbox", [element("#c")], value("true"))).toBeNull();
    expect(checkField("radio", [element("#r")], value("Yes"))).toMatchObject({ ok: false });
    expect(checkField("buttons", [element("button")], value("Yes"))).toBeNull();
    expect(checkField("file", [element("#c")], value(""))).toBeNull();
  });
});

describe("attaching a file", () => {
  const file = { id: "f0", name: "Ada Example - Resume.pdf", type: "application/pdf", data: new ArrayBuffer(4), review: false };
  const FORM = `<form><div><span>Resume</span><input type="file" style="display:none"><p></p></div><label for="other">Other</label><input id="other"></form>`;

  /** jsdom has no DataTransfer: one that carries the files, and an input that takes them. */
  function withTransfer(input: HTMLInputElement) {
    let held: File[] = [];
    class Transfer {
      files: File[] = [];
      items = { add: (added: File) => void this.files.push(added) };
    }
    vi.stubGlobal("DataTransfer", Transfer);
    Object.defineProperty(input, "files", { configurable: true, get: () => held, set: (files: File[]) => (held = files) });
  }
  afterEach(() => vi.unstubAllGlobals());

  it("is green only once the page names it", async () => {
    document.body.innerHTML = FORM;
    const input = element("input[type=file]");
    withTransfer(input);
    input.addEventListener("change", () => setTimeout(() => (element("p").textContent = input.files![0].name), 30));
    expect(await applyFill(scanDocument(document), message([], { files: [file] }), document)).toMatchObject({ filled: 1, results: [{ id: "f0", ok: true }] });
  });

  it("is to check when the page pays it no heed", async () => {
    document.body.innerHTML = FORM;
    withTransfer(element("input[type=file]"));
    const done = await applyFill(scanDocument(document), message([], { files: [file] }), document);
    expect(done).toMatchObject({ filled: 0, needsYou: [{ label: "Resume", why: "Attached: check that the page shows it." }] });
  });

  it("doesn't take a label that reads like the file's name for it", async () => {
    // Named only "resume.pdf": the box says "Resume" before anything is attached.
    document.body.innerHTML = FORM;
    withTransfer(element("input[type=file]"));
    const done = await applyFill(scanDocument(document), message([], { files: [{ ...file, name: "resume.pdf" }] }), document);
    expect(done).toMatchObject({ filled: 0, needsYou: [{ label: "Resume", why: "Attached: check that the page shows it." }] });
  });

  it("says when the browser can't, or the field is gone", () => {
    document.body.innerHTML = `<input type="file">`;
    const input = element("input");
    expect(attachFile([input], file)).toMatchObject({ ok: false, why: expect.stringContaining("attach it yourself") });
    input.remove();
    expect(attachFile([input], file)).toMatchObject({ ok: false, why: "It's no longer on the page." });
  });
});

describe("starting over", () => {
  it("stops where it was, and marks nothing", async () => {
    document.body.innerHTML = `<label for="a">A</label><input id="a"><label for="b">B</label><input id="b">`;
    let stopped = false;
    element("#a").addEventListener("change", () => (stopped = true));
    await applyFill(scanDocument(document), message([value("1"), value("2", { id: "f1" })]), document, () => stopped);
    expect(element("#b").value).toBe("");
    expect(document.querySelectorAll("[data-dossier-fill]")).toHaveLength(0);
  });
});

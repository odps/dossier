import { cleanup, render } from "@testing-library/react";
import { useState } from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { chooseOption, chosenText, selectBoxOf } from "./controls";
import { checkField, fillField } from "./fill";
import { scanDocument } from "./scan";

// (Xperia fork) Choosing in dropdowns that aren't a <select>. No real
// react-select is installed, so a small one stands in for it: the same
// markup and the same handling of focus, mouse, typing, Escape and blur
// (react-select 5), with React's own events. React runs as in a browser,
// not batched by act(): the page changes while it's being filled.

type Behaviour = {
  options: string[];
  /** Shows its options only once something is typed, after a moment, as a search for places does. */
  searched?: boolean;
  /** Only opens by the keyboard, or never. */
  opens?: "mouse" | "keyboard" | "never";
  /** What choosing does. */
  takes?: "yes" | "no" | "other" | "until-blur";
  multi?: boolean;
  /** Shown once chosen, when it isn't the option's text. */
  shown?: (option: string) => string;
  /** Its list goes at the end of the page, and it doesn't say which. */
  apart?: boolean;
};

const onKey = vi.fn();

function MiniSelect({ options, searched = false, opens = "mouse", takes = "yes", multi = false, shown = (option) => option, apart = false }: Behaviour) {
  const [focused, setFocused] = useState(false);
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [found, setFound] = useState<string[]>([]);
  const [chosen, setChosen] = useState<string[]>([]);
  const listed = searched ? found : options.filter((option) => option.toLowerCase().includes(typed.toLowerCase()));

  const choose = (option: string) => {
    if (takes === "no" || option.startsWith("(")) return;
    const value = takes === "other" ? options[options.length - 1] : option;
    setChosen(multi ? [...chosen, value] : [value]);
    setTyped("");
    setOpen(false);
  };
  const list = open && (
    <div className="select__menu">
      <div className="select__menu-list" role="listbox" id="q1-listbox">
        {listed.map((option) => (
          <div key={option} className="select__option" role="option" aria-selected={chosen.includes(option)} aria-disabled={option.startsWith("(")} onClick={() => choose(option)}>
            {option}
          </div>
        ))}
        {listed.length === 0 && <div className="select__menu-notice">No options</div>}
      </div>
    </div>
  );

  return (
    <form>
      <label htmlFor="q1">Question</label>
      <div className="select-shell">
        {/* As the real one: a press opens it only once it has the focus. */}
        <div className="select__control css-13cymwt-control" onMouseDown={() => opens === "mouse" && focused && setOpen(!open)}>
          <div className={`select__value-container${multi ? " select__value-container--is-multi" : ""}`}>
            {!typed && !multi && chosen[0] && <div className="select__single-value">{shown(chosen[0])}</div>}
            {multi &&
              chosen.map((value) => (
                <div key={value} className="select__multi-value__label">
                  {shown(value)}
                </div>
              ))}
            <input
              id="q1"
              className="select__input"
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={open}
              aria-controls={open && !apart ? "q1-listbox" : undefined}
              value={typed}
              onFocus={() => setFocused(true)}
              onBlur={() => {
                setFocused(false);
                setOpen(false);
                setTyped("");
                if (takes === "until-blur") setChosen([]);
              }}
              onKeyDown={(event) => {
                onKey(event.key);
                if (event.key === "ArrowDown" && opens !== "never") setOpen(true);
                if (event.key === "Escape") setOpen(false);
              }}
              onChange={(event) => {
                const text = event.target.value;
                setTyped(text);
                if (opens !== "never") setOpen(true);
                if (searched) setTimeout(() => setFound(options.filter((option) => text && option.toLowerCase().startsWith(text.toLowerCase()))), 30);
              }}
            />
          </div>
        </div>
        {!apart && list}
      </div>
      {apart && list}
    </form>
  );
}

const FAST = { timeoutMs: 400 };

function show(behaviour: Behaviour): HTMLInputElement {
  cleanup();
  return render(<MiniSelect {...behaviour} />).container.querySelector("input")!;
}

const choose = (input: Element, ...candidates: string[]) => chooseOption(input, candidates, FAST);

const acting = (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = false;
});
afterAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = acting;
});
beforeEach(() => onKey.mockClear());
afterEach(() => {
  vi.restoreAllMocks();
  cleanup();
  document.body.innerHTML = "";
});

describe("choosing in a react-select", () => {
  it("opens it, clicks the option and reads back that it's chosen", async () => {
    const input = show({ options: ["Yes", "No"] });
    expect(chosenText(input)).toBe("");
    expect(await choose(input, "No")).toEqual({ ok: true, chosen: "No" });
    expect(chosenText(input)).toBe("No");
    expect(input.getAttribute("aria-expanded")).toBe("false");
    // Never by the keyboard: Enter sends a form.
    expect(onKey).not.toHaveBeenCalled();
    // The scan now knows it has a value, though its input is empty.
    expect(scanDocument(document).fields[0]).toMatchObject({ kind: "combobox", label: "Question", hasValue: true });
  });

  it("works behind Dossier's window, where the browser holds the focus events back", async () => {
    vi.spyOn(document, "hasFocus").mockReturnValue(false);
    const input = show({ options: ["Yes", "No"] });
    vi.spyOn(input, "focus").mockImplementation(() => {});
    vi.spyOn(input, "blur").mockImplementation(() => {});
    expect(await choose(input, "Yes")).toEqual({ ok: true, chosen: "Yes" });
  });

  it("leaves one that already says it alone", async () => {
    const input = show({ options: ["Yes", "No"] });
    await choose(input, "Yes");
    const pressed = vi.fn();
    selectBoxOf(input)!.addEventListener("mousedown", pressed);
    expect(await choose(input, "yes")).toEqual({ ok: true, chosen: "Yes" });
    expect(pressed).not.toHaveBeenCalled();
  });

  it("says when the option isn't there, and leaves nothing typed or open", async () => {
    const input = show({ options: ["Red", "Green", "(Blue)"] });
    for (const value of ["Yes", "(Blue)"]) {
      expect(await choose(input, value)).toEqual({ ok: false, why: "None of its options is clearly this one: choose it yourself." });
      expect(input.value).toBe("");
      expect(chosenText(input)).toBe("");
      expect(input.getAttribute("aria-expanded")).toBe("false");
    }
    expect(await choose(input, " ")).toMatchObject({ ok: false });
  });

  it("chooses none of several that could be meant", async () => {
    const input = show({ options: ["Yes, with a visa", "Yes, without one", "No"] });
    expect(await choose(input, "Yes")).toMatchObject({ ok: false });
    expect(chosenText(input)).toBe("");
  });

  it("opens by the keyboard what the mouse doesn't, and says when nothing opens it", async () => {
    expect(await choose(show({ options: ["Yes", "No"], opens: "keyboard" }), "Yes")).toMatchObject({ ok: true });
    expect(onKey.mock.calls.flat()).toEqual(["ArrowDown"]);
    const input = show({ options: ["Yes", "No"], opens: "never" });
    expect(await choose(input, "Yes")).toEqual({ ok: false, why: "Its list didn’t open: choose this one yourself." });
    expect(input.value).toBe("");
  });

  it("never says it's chosen when the page doesn't take it, forgets it or takes another", async () => {
    expect(await choose(show({ options: ["Yes", "No"], takes: "no" }), "Yes")).toMatchObject({ ok: false, why: expect.stringContaining("didn’t take it") });
    expect(await choose(show({ options: ["Yes", "No"], takes: "until-blur" }), "Yes")).toMatchObject({ ok: false, why: expect.stringContaining("didn’t keep it") });
    expect(await choose(show({ options: ["Yes", "No"], takes: "other" }), "Yes")).toMatchObject({ ok: false });
  });

  it("searches a place by its town and picks the one in the right country, to check", async () => {
    const input = show({ searched: true, options: ["Valencia, Carabobo, Venezuela", "Valencia, Comunidad Valenciana, España", "Madrid, Spain"] });
    expect(await choose(input, "Valencia, Spain")).toEqual({ ok: true, chosen: "Valencia, Comunidad Valenciana, España", why: "It chose “Valencia, Comunidad Valenciana, España”: check it." });
    const two = show({ searched: true, options: ["Valencia, Comunidad Valenciana, Spain", "Valencia, Galicia, Spain"] });
    expect(await choose(two, "Valencia, Spain")).toMatchObject({ ok: false });
    expect(chosenText(two)).toBe("");
    expect(two.value).toBe("");
  });

  it("takes a short form of the option for it, to check", async () => {
    const input = show({ options: ["France +33", "Spain +34"], shown: (option) => option.split(" ")[1] });
    expect(await choose(input, "Spain")).toEqual({ ok: true, chosen: "Spain +34", why: "It chose “Spain +34”: check it." });
  });

  it("finds a list the page puts elsewhere, not another one that was open", async () => {
    const input = show({ options: ["Yes", "No"], apart: true });
    const other = document.createElement("div");
    other.innerHTML = `<div role="listbox"><div role="option">Yes</div></div>`;
    document.body.append(other);
    const clicked = vi.fn();
    other.addEventListener("click", clicked);
    expect(await choose(input, "Yes")).toEqual({ ok: true, chosen: "Yes" });
    expect(clicked).not.toHaveBeenCalled();
  });

  it("chooses several where several can be", async () => {
    const input = show({ options: ["Python", "Go", "Rust"], multi: true });
    expect(scanDocument(document).fields[0]).toMatchObject({ kind: "combobox", multiple: true, hasValue: false });
    expect(await fillField("combobox", [input], { id: "f0", value: "Python, Rust", values: ["Python", "Rust"], review: false })).toEqual({ id: "f0", ok: true });
    expect(chosenText(input)).toBe("Python, Rust");
    expect(checkField("combobox", [input], { id: "f0", value: "", review: false })).toBeNull();
  });
});

describe("choosing in an input with suggestions", () => {
  /** An input that keeps what's typed, with a list under it once there's text. */
  function suggest(options: string[], { takes = true, link = false, closes = false } = {}) {
    document.body.innerHTML = `<label for="loc">Location</label><input id="loc" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="list"><ul id="list" role="listbox" hidden></ul>`;
    const input = document.getElementById("loc") as HTMLInputElement;
    const list = document.getElementById("list")!;
    const close = () => {
      list.hidden = true;
      input.setAttribute("aria-expanded", "false");
    };
    input.addEventListener("input", () => {
      const matching = input.value ? options.filter((option) => option.startsWith(input.value)) : [];
      list.innerHTML = matching.map((option) => `<li role="option">${link ? `<a href="#elsewhere">${option}</a>` : option}</li>`).join("");
      list.hidden = matching.length === 0;
      input.setAttribute("aria-expanded", String(matching.length > 0));
    });
    list.addEventListener("click", (event) => {
      if (!takes) return void (closes && close());
      input.value = (event.target as Element).textContent ?? "";
      close();
    });
    input.addEventListener("keydown", (event) => event.key === "Escape" && close());
    return input;
  }

  it("types, picks the suggestion and reads it back", async () => {
    const input = suggest(["Valencia, Spain", "Valladolid, Spain"]);
    expect(await chooseOption(input, ["Valencia, Spain"], FAST)).toEqual({ ok: true, chosen: "Valencia, Spain" });
    expect(input.value).toBe("Valencia, Spain");
  });

  it("doesn't take what it typed for a choice", async () => {
    const input = suggest(["Spain"], { takes: false });
    expect(await chooseOption(input, ["Spain"], FAST)).toMatchObject({ ok: false });
    expect(input.value).toBe("");
    expect(input.getAttribute("aria-expanded")).toBe("false");
  });

  it("doesn't take its list closing on what it typed for a choice", async () => {
    // It typed "Valencia" to search, and the list closed with only that in it.
    const input = suggest(["Valencia, Spain"], { takes: false, closes: true });
    expect(await chooseOption(input, ["Valencia, Spain"], FAST)).toMatchObject({ ok: false });
    expect(input.value).toBe("");
    // The very words it typed: maybe chosen, never sure.
    const same = suggest(["Spain"], { takes: false, closes: true });
    expect(await chooseOption(same, ["Spain"], FAST)).toEqual({ ok: true, chosen: "Spain", why: "It chose “Spain”: check it." });
  });

  it("follows no link", async () => {
    const input = suggest(["Spain"], { link: true });
    expect(await chooseOption(input, ["Spain"], FAST)).toEqual({ ok: false, why: "Choose this one yourself." });
  });

  it("says so when no suggestion comes, and clears what it typed", async () => {
    const input = suggest([]);
    expect(await fillField("combobox", [input], { id: "f0", value: "Valencia", review: true })).toMatchObject({ id: "f0", ok: false });
    expect(input.value).toBe("");
  }, 15_000);
});

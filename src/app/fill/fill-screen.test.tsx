import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { FillContext } from "@/lib/form-filler/context";
import { ANSWERS } from "@/lib/form-filler/forms.test-data";
import { PROTOCOL, PROTOCOL_VERSION, type ScannedField } from "@/lib/form-filler/types";

import { FillScreen } from "./fill-screen";

// (Xperia fork) The /fill window: it says hello to the page, shows what goes
// where, and sends values to the page's origin only once Fill is clicked.

const actions = vi.hoisted(() => ({ loadFill: vi.fn(), draftFormAnswers: vi.fn(), noteFormFilled: vi.fn() }));
vi.mock("./actions", () => actions);
vi.mock("@/hooks/use-job", () => ({ useJob: () => null }));

const PAGE = "https://jobs.example";
const context = (overrides: Partial<FillContext> = {}): FillContext => ({
  linked: true,
  applications: [{ id: "acme", company: "Acme", role: "Engineer", hasResume: false, hasLetter: false }],
  applicationId: "acme",
  profiles: [{ id: "p1", name: "Main" }],
  profileId: "p1",
  answers: ANSWERS,
  prepared: [],
  autoFill: "ask",
  ...overrides,
});

const field = (id: string, overrides: Partial<ScannedField>): ScannedField => ({
  id,
  kind: "text",
  label: "",
  name: "",
  htmlId: "",
  placeholder: "",
  autocomplete: "",
  description: "",
  section: "",
  options: [],
  required: false,
  multiple: false,
  hasValue: false,
  maxLength: null,
  accept: "",
  ...overrides,
});

const FORM = {
  p: PROTOCOL,
  v: PROTOCOL_VERSION,
  type: "form",
  key: "key",
  page: { url: `${PAGE}/apply`, title: "Apply", lang: "en" },
  fields: [field("f0", { label: "First name" }), field("f1", { label: "Why us?", kind: "textarea" }), field("f2", { label: "Gender", kind: "select", options: ["Male", "Female"] })],
  frames: [],
};

let page: Window;
let sent: { message: { type: string; values?: unknown[]; unanswered?: unknown[] }; origin: string }[];

/** A message to the window, as if from the page. */
const fromPage = (data: unknown, source: Window = page, origin = PAGE) => act(() => window.dispatchEvent(new MessageEvent("message", { data, origin, source })));

beforeEach(() => {
  const frame = document.createElement("iframe");
  document.body.append(frame);
  page = frame.contentWindow!;
  sent = [];
  page.postMessage = ((message: { type: string }, origin: string) => sent.push({ message, origin })) as Window["postMessage"];
  Object.defineProperty(window, "opener", { value: page, configurable: true });
  actions.loadFill.mockResolvedValue({ ok: true, data: context() });
  actions.noteFormFilled.mockResolvedValue({ ok: true, data: null });
});
afterEach(() => {
  Object.defineProperty(window, "opener", { value: null, configurable: true });
  vi.clearAllMocks();
});

describe("FillScreen", () => {
  it("says hello to the page's origin, shows the plan, and sends nothing more before Fill", async () => {
    render(<FillScreen from={PAGE} />);
    expect(sent).toEqual([{ message: { p: PROTOCOL, v: PROTOCOL_VERSION, type: "hello" }, origin: PAGE }]);
    expect(screen.getByRole("heading", { name: "Fill the form on jobs.example" })).toBeInTheDocument();

    await fromPage(FORM);
    expect(await screen.findByRole("textbox", { name: "First name" })).toHaveValue("Ada");
    expect(actions.loadFill).toHaveBeenCalledWith({ key: "key", origin: PAGE, page: { url: `${PAGE}/apply`, title: "Apply" }, applicationId: undefined, profileId: null });
    expect(screen.getByRole("region", { name: "Left alone" })).toHaveTextContent("Gender");
    expect(sent.map((entry) => entry.message.type)).toEqual(["hello"]);

    await userEvent.type(screen.getByRole("textbox", { name: "Why us?" }), "The product.");
    await userEvent.click(screen.getByRole("button", { name: "Fill the form on jobs.example" }));
    const fill = sent.at(-1)!;
    expect(fill.origin).toBe(PAGE);
    expect(fill.message).toMatchObject({
      type: "fill",
      values: [
        { id: "f0", value: "Ada", review: false },
        { id: "f1", value: "The product.", review: false },
      ],
      unanswered: [],
    });

    await fromPage({ p: PROTOCOL, v: PROTOCOL_VERSION, type: "filled", results: [{ id: "f0", ok: true }, { id: "f1", ok: false, why: "Refused." }] });
    expect(screen.getByText(/Filled 1 field\./)).toBeInTheDocument();
    expect(screen.getByText("Why us?: Refused.")).toBeInTheDocument();
    await waitFor(() => expect(actions.noteFormFilled).toHaveBeenCalledWith({ applicationId: "acme", host: "jobs.example", filled: 1, review: 1, attached: [], answers: [] }));
  });

  it("ignores messages from other windows and other sites", async () => {
    render(<FillScreen from={PAGE} />);
    await fromPage(FORM, window);
    await fromPage(FORM, page, "https://evil.example");
    expect(actions.loadFill).not.toHaveBeenCalled();
  });

  it("won't fill for a bookmarklet that isn't this install's, but still offers the answers to copy", async () => {
    actions.loadFill.mockResolvedValue({ ok: true, data: context({ linked: false }) });
    render(<FillScreen from={PAGE} />);
    await fromPage(FORM);
    expect(await screen.findByRole("alert")).toHaveTextContent("isn’t this Dossier’s current one");
    expect(screen.getByRole("button", { name: "Fill the form on jobs.example" })).toBeDisabled();
    expect(screen.getByText("All your answers, to copy")).toBeInTheDocument();
  });

  it("only offers the answers to copy without a page", async () => {
    Object.defineProperty(window, "opener", { value: null, configurable: true });
    render(<FillScreen from={null} />);
    expect(screen.getByRole("heading", { name: "Your answers for application forms" })).toBeInTheDocument();
    expect(await screen.findByText("ada@example.com")).toBeInTheDocument();
    expect(actions.loadFill).toHaveBeenCalledWith({ key: null, origin: null, page: null, applicationId: undefined, profileId: null });
    expect(sent).toEqual([]);
  });
});

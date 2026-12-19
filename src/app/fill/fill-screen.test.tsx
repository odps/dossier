import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { FillContext } from "@/lib/form-filler/context";
import { ANSWERS } from "@/lib/form-filler/forms.test-data";
import { answerRef } from "@/lib/form-filler/prepared";
import { PROTOCOL, PROTOCOL_VERSION, type ScannedField } from "@/lib/form-filler/types";

import { FillScreen } from "./fill-screen";

// (Xperia fork) The /fill window: it says hello to the page, shows what goes
// where, and sends values to the page's origin only once Fill is clicked.

const actions = vi.hoisted(() => ({ loadFill: vi.fn(), draftFormAnswers: vi.fn(), noteFormFilled: vi.fn(), claimAutoFill: vi.fn(), keepFormAnswers: vi.fn() }));
vi.mock("./actions", () => actions);
/** What the window does when its draft job changes, as the latest render gave it. */
const job = vi.hoisted(() => ({ onChange: undefined as ((view: unknown) => void) | undefined }));
vi.mock("@/hooks/use-job", () => ({
  useJob: (_id: string | null, _revision: number, onChange: (view: unknown) => void) => {
    job.onChange = onChange;
    return null;
  },
}));

const PAGE = "https://jobs.example";
const context = (overrides: Partial<FillContext> = {}): FillContext => ({
  linked: true,
  applications: [{ id: "acme", company: "Acme", role: "Engineer", hasResume: false, hasLetter: false }],
  applicationId: "acme",
  profiles: [{ id: "p1", name: "Main" }],
  profileId: "p1",
  answers: ANSWERS,
  prepared: [],
  approved: false,
  inQueue: false,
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
  build: 2,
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
  actions.claimAutoFill.mockResolvedValue({ ok: true, data: { claimed: true } });
  actions.draftFormAnswers.mockResolvedValue({ ok: true, data: { jobId: null, kept: false } });
  actions.keepFormAnswers.mockResolvedValue({ ok: true, data: null });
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
    await waitFor(() => expect(actions.noteFormFilled).toHaveBeenCalledWith({ applicationId: "acme", host: "jobs.example", filled: 1, review: 1, attached: [], answers: [], note: true }));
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

  it("fills a form validated in the queue by itself, once the server gives it its one fill", async () => {
    const why = { ...FORM.fields[1], name: "why", htmlId: "why" };
    const form = { ...FORM, fields: [FORM.fields[0], why] };
    const prepared = [{ ref: { name: "why", htmlId: "why", label: "why us", kind: "textarea", options: "" }, value: "The product.", by: "user" as const, review: false, required: false, evidence: "", missing: "", questionKey: null }];
    actions.loadFill.mockResolvedValue({ ok: true, data: context({ approved: true, autoFill: "auto", prepared }) });
    render(<FillScreen from={PAGE} />);
    await fromPage(form);
    await waitFor(() => expect(sent.at(-1)?.message.type).toBe("fill"));
    expect(actions.claimAutoFill).toHaveBeenCalledWith({ applicationId: "acme" });
    expect(sent.at(-1)).toMatchObject({ origin: PAGE, message: { values: [{ id: "f0", value: "Ada" }, { id: "f1", value: "The product.", review: false }] } });
    expect(screen.getByText(/You validated this application in Ready to validate/)).toBeInTheDocument();
    expect(actions.draftFormAnswers).not.toHaveBeenCalled();
  });

  it("shows what to check in an AI draft prepared in the queue, as the queue did", async () => {
    const why = { ...FORM.fields[1], name: "why", htmlId: "why" };
    const prepared = [{ ref: { name: "why", htmlId: "why", label: "why us", kind: "textarea", options: "" }, value: "I led the Angular front end.", by: "ai" as const, review: true, required: false, evidence: "", missing: "Your profile doesn't mention Angular.", questionKey: null }];
    actions.loadFill.mockResolvedValue({ ok: true, data: context({ prepared }) });
    render(<FillScreen from={PAGE} />);
    await fromPage({ ...FORM, fields: [FORM.fields[0], why] });
    expect(await screen.findByRole("textbox", { name: "Why us?" })).toHaveValue("I led the Angular front end.");
    expect(screen.getByText(/Check it: Your profile doesn't mention Angular\./)).toBeInTheDocument();

    // Written over by the user: theirs, with nothing to check.
    await userEvent.clear(screen.getByRole("textbox", { name: "Why us?" }));
    await userEvent.type(screen.getByRole("textbox", { name: "Why us?" }), "The product.");
    expect(screen.queryByText(/Check it: Your profile doesn't mention Angular/)).not.toBeInTheDocument();
  });

  it("waits for a click when the fill was taken already, the form isn't the one validated, or the bookmarklet is older", async () => {
    actions.claimAutoFill.mockResolvedValue({ ok: true, data: { claimed: false } });
    actions.loadFill.mockResolvedValue({ ok: true, data: context({ approved: true, autoFill: "auto" }) });
    const { unmount } = render(<FillScreen from={PAGE} />);
    await fromPage({ ...FORM, fields: [FORM.fields[0]] });
    await waitFor(() => expect(actions.claimAutoFill).toHaveBeenCalled());
    expect(sent.map((entry) => entry.message.type)).toEqual(["hello"]);
    unmount();

    // A required question with no answer: not the form that was validated.
    actions.claimAutoFill.mockClear();
    render(<FillScreen from={PAGE} />);
    await fromPage({ ...FORM, fields: [FORM.fields[0], { ...FORM.fields[1], required: true }] });
    expect(await screen.findByText(/isn’t quite the one you validated/)).toBeInTheDocument();
    expect(actions.claimAutoFill).not.toHaveBeenCalled();
  });

  it("asks for the new bookmarklet when an older one sent the form, and never fills by itself for it", async () => {
    actions.loadFill.mockResolvedValue({ ok: true, data: context({ approved: true, autoFill: "auto" }) });
    render(<FillScreen from={PAGE} />);
    const { build, ...old } = FORM;
    void build;
    await fromPage({ ...old, fields: [FORM.fields[0]] });
    expect(await screen.findByText(/Get the new bookmarklet in Form filler/)).toBeInTheDocument();
    expect(actions.claimAutoFill).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Fill the form on jobs.example" })).toBeEnabled();
  });

  it("drafts what's left by itself once, for an application validated and not prepared, keeping the page's fields with it", async () => {
    actions.loadFill.mockResolvedValue({ ok: true, data: context({ approved: true }) });
    render(<FillScreen from={PAGE} />);
    await fromPage(FORM);
    await waitFor(() => expect(actions.draftFormAnswers).toHaveBeenCalledTimes(1));
    expect(actions.draftFormAnswers).toHaveBeenCalledWith(
      expect.objectContaining({ applicationId: "acme", auto: true, form: FORM, origin: PAGE, chosen: false, questions: [{ id: "f1", label: "Why us?", description: "", options: [], maxLength: null }] }),
    );
    // Read again: not a second time.
    await fromPage(FORM);
    await waitFor(() => expect(actions.loadFill).toHaveBeenCalledTimes(2));
    expect(actions.draftFormAnswers).toHaveBeenCalledTimes(1);
  });

  it("says the user chose the application in the window, and reads what was kept with it once the draft is done", async () => {
    actions.loadFill.mockResolvedValue({ ok: true, data: context({ applicationId: null }) });
    actions.draftFormAnswers.mockResolvedValue({ ok: true, data: { jobId: "job", kept: true } });
    render(<FillScreen from={PAGE} />);
    await fromPage(FORM);
    actions.loadFill.mockResolvedValue({ ok: true, data: context() });
    await userEvent.selectOptions(await screen.findByLabelText("Application"), "acme");
    await waitFor(() => expect(actions.draftFormAnswers).toHaveBeenCalledWith(expect.objectContaining({ applicationId: "acme", form: FORM, origin: PAGE, chosen: true })));

    // Done: the remembered answer comes from the preparation, not from the job's result.
    const prepared = [{ ref: answerRef(FORM.fields[1]), value: "Remembered.", by: "saved" as const, review: true, evidence: "", missing: "", required: false, questionKey: null }];
    actions.loadFill.mockResolvedValue({ ok: true, data: context({ prepared }) });
    const calls = actions.loadFill.mock.calls.length;
    act(() => job.onChange?.({ id: "job", type: "form-answers", status: "DONE", step: null, error: null, result: { answers: [] } }));
    await waitFor(() => expect(actions.loadFill).toHaveBeenCalledTimes(calls + 1));
    expect(actions.loadFill).toHaveBeenLastCalledWith({ key: "key", origin: PAGE, page: { url: `${PAGE}/apply`, title: "Apply" }, applicationId: "acme", profileId: "p1" });
    expect(await screen.findByRole("textbox", { name: "Why us?" })).toHaveValue("Remembered.");
  });

  it("says to tell Ready to validate it was sent for an application prepared there, even one chosen here", async () => {
    actions.loadFill.mockResolvedValue({ ok: true, data: context({ inQueue: true }) });
    render(<FillScreen from={PAGE} />);
    await fromPage(FORM);
    await userEvent.click(await screen.findByRole("button", { name: "Fill the form on jobs.example" }));
    await fromPage({ p: PROTOCOL, v: PROTOCOL_VERSION, type: "filled", results: [{ id: "f0", ok: true }] });
    expect(screen.getByText(/Then say in Ready to validate that you sent it\./)).toBeInTheDocument();
  });

  it("only offers the answers to copy on a site that forbids filling", async () => {
    render(<FillScreen from="https://www.linkedin.com" />);
    await fromPage(FORM, page, "https://www.linkedin.com");
    expect(await screen.findByText(/doesn’t allow filling its forms automatically/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Fill the form on www.linkedin.com" })).toBeDisabled();
  });

  it("offers to remember the answers the user wrote, once it's filled", async () => {
    render(<FillScreen from={PAGE} />);
    await fromPage(FORM);
    await userEvent.type(await screen.findByRole("textbox", { name: "Why us?" }), "The product.");
    await userEvent.click(screen.getByRole("button", { name: "Fill the form on jobs.example" }));
    await fromPage({ p: PROTOCOL, v: PROTOCOL_VERSION, type: "filled", results: [{ id: "f0", ok: true }, { id: "f1", ok: true, why: "Check the list." }] });
    expect(screen.getByText("Why us?: Check the list.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "For Acme" }));
    expect(actions.keepFormAnswers).toHaveBeenCalledWith({ applicationId: "acme", scope: "company", answers: [{ question: "Why us?", options: [], answer: "The product." }] });
    expect(screen.queryByRole("group", { name: "Remember these answers" })).not.toBeInTheDocument();
  });
  it("says in the outcome which file it couldn't attach, after the toast is gone", async () => {
    actions.loadFill.mockResolvedValue({ ok: true, data: context({ applications: [{ id: "acme", company: "Acme", role: "Engineer", hasResume: true, hasLetter: false }] }) });
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("", { status: 500 }));
    render(<FillScreen from={PAGE} />);
    await fromPage({ ...FORM, fields: [field("f0", { label: "First name" }), field("f1", { label: "Resume/CV", kind: "file", accept: ".pdf" })] });
    await userEvent.click(await screen.findByRole("button", { name: "Fill the form on jobs.example" }));
    await waitFor(() => expect(sent.at(-1)!.message).toMatchObject({ type: "fill", files: [] }));
    expect(fetch).toHaveBeenCalledWith("/api/pdf?doc=resume&application=acme");

    await fromPage({ p: PROTOCOL, v: PROTOCOL_VERSION, type: "filled", results: [{ id: "f0", ok: true }] });
    expect(screen.getByText(/Filled 1 field\./)).toBeInTheDocument();
    expect(screen.getByText("Resume/CV: The tailored resume's PDF couldn't be made: attach it yourself.")).toBeInTheDocument();
    fetch.mockRestore();
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";

import { getPublicJson, type PublicAnswer } from "@/lib/job-search/ats-http";

import { fieldsFromGreenhouse, fieldsFromWorkable, formSourceOf, readForm } from "./form-source";

// (Xperia fork) Forms read from the systems that publish them, on answers in
// their shape with made-up questions. No request is sent.

vi.mock("@/lib/job-search/ats-http", () => ({ getPublicJson: vi.fn() }));
const answer = (value: PublicAnswer) => vi.mocked(getPublicJson).mockResolvedValue(value);
beforeEach(() => vi.mocked(getPublicJson).mockReset());

const text = (label: string, name: string, required = false, type = "input_text") => ({ description: null, label, required, fields: [{ name, type, values: [] }] });
const GREENHOUSE = {
  id: 123456,
  absolute_url: "https://job-boards.greenhouse.io/acme/jobs/123456",
  questions: [
    text("First Name", "first_name", true),
    { ...text("Resume/CV", "resume", true, "input_file"), fields: [{ name: "resume", type: "input_file", values: [] }, { name: "resume_text", type: "textarea", values: [] }] },
    { description: "&lt;p&gt;Any &amp; all&lt;/p&gt;", label: "Do you have <b>3 years</b> with Python?", required: true, fields: [{ name: "question_1001", type: "multi_value_single_select", values: [{ label: "Yes", value: 1 }, { label: "No", value: 0 }] }] },
    { ...text("Which of these do you use?", "question_1002[]", false, "multi_value_multi_select"), fields: [{ name: "question_1002[]", type: "multi_value_multi_select", values: [{ label: "Airflow", value: 5 }, { label: "dbt", value: 6 }] }] },
    text("Internal id", "question_1003", false, "input_hidden"),
  ],
  compliance: [{ type: "eeoc", questions: [{ required: false, label: "Gender", fields: [{ name: "gender", type: "multi_value_single_select", values: [] }] }] }],
};

const WORKABLE = [
  { name: "Personal information", fields: [{ id: "firstname", label: "First name", required: true, maxLength: 127, type: "text" }, { id: "phone", label: "Phone", required: false, helper: "To call you.", maxLength: 255, type: "phone" }] },
  { name: "Profile", fields: [{ id: "education", label: "Education", required: false, type: "group", fields: [] }, { id: "resume", label: "Resume", required: true, supportedFileTypes: [".pdf", ".docx"], type: "file" }] },
  {
    name: "Details",
    fields: [
      { id: "CA_1", label: "Notice period", required: false, options: [{ name: "1", value: "Now" }, { name: "2", value: " 1 month" }], singleOption: true, type: "dropdown" },
      { id: "QA_2", label: "Do you use Python daily?", required: true, type: "boolean" },
      { id: "QA_3", label: "Why Acme?", required: true, type: "paragraph" },
    ],
  },
  { fields: [{ id: "privacy_policy", onlyTrueAllowed: true, required: true, type: "boolean" }] },
];

describe("where a form can be read", () => {
  it("knows Greenhouse's and Workable's by the posting's reference or link, and leaves the rest to the browser", () => {
    expect(formSourceOf({ postingUrl: "", atsRef: "GREENHOUSE:acme:123456" })).toEqual({ source: "GREENHOUSE", board: "acme", jobId: "123456" });
    expect(formSourceOf({ postingUrl: "https://job-boards.greenhouse.io/acme/jobs/123456", atsRef: "" })).toEqual({ source: "GREENHOUSE", board: "acme", jobId: "123456" });
    expect(formSourceOf({ postingUrl: "https://apply.workable.com/acme/j/AB12CD34EF/", atsRef: "" })).toEqual({ source: "WORKABLE", shortcode: "AB12CD34EF" });
    expect(formSourceOf({ postingUrl: "https://jobs.lever.co/acme/0a1b2c3d-1111-2222-3333-444455556666", atsRef: "" })).toEqual({ source: "BROWSER" });
    expect(formSourceOf({ postingUrl: "https://careers.example/jobs/1", atsRef: "" })).toEqual({ source: "BROWSER" });
    expect(formSourceOf({ postingUrl: "", atsRef: "GREENHOUSE:acme:../../evil" })).toEqual({ source: "BROWSER" });
  });
});

describe("Greenhouse's answer", () => {
  it("becomes the fields its page has, without the diversity survey, the pasted resume or what's hidden", () => {
    const fields = fieldsFromGreenhouse(GREENHOUSE)!;
    expect(fields.map(({ id, kind, label, name, required, options }) => ({ id, kind, label, name, required, options }))).toEqual([
      { id: "f0", kind: "text", label: "First Name", name: "first_name", required: true, options: [] },
      { id: "f1", kind: "file", label: "Resume/CV", name: "resume", required: true, options: [] },
      { id: "f2", kind: "select", label: "Do you have 3 years with Python?", name: "question_1001", required: true, options: ["Yes", "No"] },
      { id: "f3", kind: "checkboxes", label: "Which of these do you use?", name: "question_1002[]", required: false, options: ["Airflow", "dbt"] },
    ]);
    expect(fields[2]).toMatchObject({ htmlId: "question_1001", description: "Any & all", multiple: false, hasValue: false });
    expect(fields[3].multiple).toBe(true);
  });

  it("is null in any other shape", () => {
    for (const json of [null, [], {}, { questions: [] }, { questions: [{ label: "No fields", fields: [] }] }, "<html>"]) expect(fieldsFromGreenhouse(json)).toBeNull();
  });
});

describe("Workable's answer", () => {
  it("becomes the fields its page has, without the repeated jobs and degrees", () => {
    expect(fieldsFromWorkable(WORKABLE)!.map(({ kind, label, name, options, maxLength }) => ({ kind, label, name, options, maxLength }))).toEqual([
      { kind: "text", label: "First name", name: "firstname", options: [], maxLength: 127 },
      { kind: "tel", label: "Phone", name: "phone", options: [], maxLength: 255 },
      { kind: "file", label: "Resume", name: "resume", options: [], maxLength: null },
      { kind: "select", label: "Notice period", name: "CA_1", options: ["Now", "1 month"], maxLength: null },
      { kind: "radio", label: "Do you use Python daily?", name: "QA_2", options: ["Yes", "No"], maxLength: null },
      { kind: "textarea", label: "Why Acme?", name: "QA_3", options: [], maxLength: null },
      { kind: "checkbox", label: "Privacy policy", name: "privacy_policy", options: [], maxLength: null },
    ]);
  });

  it("is null in any other shape", () => {
    for (const json of [null, {}, [], [{ name: "x" }], { error: "not found" }]) expect(fieldsFromWorkable(json)).toBeNull();
  });
});

describe("reading a form", () => {
  it("asks the system's own address and says where a person opens it", async () => {
    answer({ status: 200, json: GREENHOUSE });
    const form = await readForm({ source: "GREENHOUSE", board: "acme", jobId: "123456" });
    expect(getPublicJson).toHaveBeenCalledWith("https://boards-api.greenhouse.io/v1/boards/acme/jobs/123456?questions=true", undefined);
    expect(form).toMatchObject({ state: "ok", url: expect.stringMatching(/^https:\/\/[\w.-]*greenhouse\.io\/.*acme.*123456/) });

    answer({ status: 200, json: WORKABLE });
    expect(await readForm({ source: "WORKABLE", shortcode: "AB12CD34EF" })).toMatchObject({ state: "ok", url: "https://apply.workable.com/j/AB12CD34EF/apply" });
  });

  it("is closed at a 404, and for the browser whenever it can't tell", async () => {
    answer({ status: 404, json: null });
    expect(await readForm({ source: "GREENHOUSE", board: "acme", jobId: "1" })).toEqual({ state: "closed" });
    for (const value of [{ status: 429, json: null }, { status: 500, json: null }, { status: null, why: "robots" }, { status: null, why: "not-json" }, { status: 200, json: { changed: true } }] as PublicAnswer[]) {
      answer(value);
      expect(await readForm({ source: "WORKABLE", shortcode: "AB12CD34EF" })).toEqual({ state: "browser" });
    }
  });

  it("asks nothing for a form only the browser can read", async () => {
    expect(await readForm({ source: "BROWSER" })).toEqual({ state: "browser" });
    expect(getPublicJson).not.toHaveBeenCalled();
  });
});

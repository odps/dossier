import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { bookmarkletHref } from "./bookmarklet";
import { buildBookmarkletCode, GENERATED_FILE, generatedModule } from "./bookmarklet/build";
import { BOOKMARKLET_CODE } from "./bookmarklet-code.generated";
import { ANSWERS } from "./forms.test-data";
import { planFill } from "./match";
import { fillNote, HOST } from "./note";
import { forbiddenFillHost, originHost, pageOrigin } from "./origin";
import { BOOKMARKLET_BUILD, PROTOCOL, PROTOCOL_VERSION, type ScannedField } from "./types";
import { buildFill, fileNameFrom, readPageMessage, rowValue } from "./window";

// (Xperia fork) The /fill window's side: what it accepts from a page, what it
// sends back, which site it may talk to, and the bookmarklet's link.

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

describe("the site a window talks to", () => {
  it("is exactly an https origin, or http on this computer", () => {
    expect(pageOrigin("https://boards.greenhouse.io")).toBe("https://boards.greenhouse.io");
    expect(pageOrigin("http://localhost:3000")).toBe("http://localhost:3000");
    expect(pageOrigin("http://jobs.example.com")).toBeNull();
    expect(pageOrigin("https://boards.greenhouse.io/acme")).toBeNull();
    expect(pageOrigin("https://boards.greenhouse.io/")).toBeNull();
    expect(pageOrigin("javascript:alert(1)")).toBeNull();
    expect(pageOrigin("*")).toBeNull();
    expect(pageOrigin(null)).toBeNull();
    expect(originHost("https://jobs.lever.co")).toBe("jobs.lever.co");
  });
});

describe("sites it never fills", () => {
  it("are LinkedIn, Indeed, InfoJobs and Glassdoor, in every country and subdomain", () => {
    for (const host of ["linkedin.com", "www.linkedin.com", "es.linkedin.com", "indeed.com", "es.indeed.com", "smartapply.indeed.com", "indeed.co.uk", "www.infojobs.net", "infojobs.it", "glassdoor.com", "www.glassdoor.co.uk", "WWW.LINKEDIN.COM", "www.linkedin.com:443", "www.linkedin.com."])
      expect(forbiddenFillHost(host), host).toBe(true);
    for (const host of ["boards.greenhouse.io", "jobs.lever.co", "linkedin.example.com", "notindeed.com", "indeedjobs.com", "glassdoor-careers.example", "careers.infojobs-group.example", "localhost:3000"]) expect(forbiddenFillHost(host), host).toBe(false);
  });
});

describe("messages from the page", () => {
  const form = { p: PROTOCOL, v: PROTOCOL_VERSION, type: "form", key: "k", page: { url: "https://jobs.example/apply", title: "Apply", lang: "en" }, fields: [field("f0", { label: "Email", kind: "email" })], frames: [] };

  it("accepts a well-formed form and a fill report", () => {
    expect(readPageMessage(form)).toMatchObject({ type: "form", fields: [{ id: "f0", label: "Email" }] });
    expect(readPageMessage({ p: PROTOCOL, v: PROTOCOL_VERSION, type: "filled", results: [{ id: "f0", ok: true }] })).toMatchObject({ type: "filled" });
  });

  it("takes a form with the bookmarklet's build, or from one installed before it had any", () => {
    expect(readPageMessage({ ...form, build: BOOKMARKLET_BUILD })).toMatchObject({ type: "form", build: BOOKMARKLET_BUILD });
    expect(readPageMessage(form)).not.toHaveProperty("build");
    expect(readPageMessage({ ...form, build: "2" })).toBeNull();
    // The version stays at 1: an installed bookmarklet only answers a hello of its own.
    expect(PROTOCOL_VERSION).toBe(1);
  });

  it("ignores anything else: other protocols, versions, kinds, ids and oversized text", () => {
    expect(readPageMessage({ ...form, p: "other" })).toBeNull();
    expect(readPageMessage({ ...form, v: 2 })).toBeNull();
    expect(readPageMessage({ ...form, type: "fill" })).toBeNull();
    expect(readPageMessage({ ...form, fields: [field("f0", { kind: "password" as "text" })] })).toBeNull();
    expect(readPageMessage({ ...form, fields: [field("<img>", {})] })).toBeNull();
    expect(readPageMessage({ ...form, fields: [field("f0", { label: "x".repeat(5000) })] })).toBeNull();
    expect(readPageMessage({ ...form, frames: [{ host: "x", url: "javascript:alert(1)" }] })).toBeNull();
    expect(readPageMessage("hello")).toBeNull();
    expect(readPageMessage(null)).toBeNull();
  });
});

describe("what the window sends", () => {
  const fields = [
    field("f0", { label: "First name" }),
    field("f1", { label: "Why us?", kind: "textarea" }),
    field("f2", { label: "Resume", kind: "file" }),
    field("f3", { label: "Cover letter", kind: "file" }),
    field("f4", { label: "I accept the privacy policy", kind: "checkbox" }),
    field("f5", { label: "Pronouns" }),
    field("f6", { label: "Email", kind: "email", hasValue: true }),
    field("f7", { label: "Postal code" }),
  ];
  const plan = planFill(fields, { ...ANSWERS, text: { ...ANSWERS.text, postalCode: "" } });

  it("sends Dossier's answers, the files to attach, and which fields are left for the user", () => {
    expect(buildFill(fields, plan, {}, { resume: true, letter: false })).toEqual({
      values: [{ id: "f0", value: "Ada", review: false }],
      files: [{ id: "f2", doc: "resume" }],
      // The cover letter the user chose not to attach isn't theirs to fill either.
      unanswered: [{ id: "f1" }, { id: "f7" }],
    });
  });

  it("sends the user's changes and AI drafts, these to check, but never a consent box or a sensitive answer", () => {
    const sent = buildFill(
      fields,
      plan,
      {
        f0: { value: "Adeline", by: "user" },
        f1: { value: "Because of the product.", by: "ai" },
        f4: { value: "true", by: "user" },
        f5: { value: "she/her", by: "user" },
        f6: { value: "ada@example.com", by: "user" },
      },
      { resume: false, letter: false },
    );
    expect(sent.values).toEqual([
      { id: "f0", value: "Adeline", review: false },
      { id: "f1", value: "Because of the product.", review: true },
      { id: "f6", value: "ada@example.com", review: false },
    ]);
    expect(sent.files).toEqual([]);
  });

  it("clears a value the user emptied", () => {
    expect(rowValue(plan[0], { value: "", by: "user" })).toBeNull();
  });

  it("names the PDF as the server does", () => {
    expect(fileNameFrom(`attachment; filename="Ada Example - Acme - Resume.pdf"; filename*=UTF-8''Ada%20Example%20%E2%80%93%20Acme%20%E2%80%93%20Resume.pdf`, "resume.pdf")).toBe("Ada Example – Acme – Resume.pdf");
    expect(fileNameFrom(`attachment; filename="Resume.pdf"`, "resume.pdf")).toBe("Resume.pdf");
    expect(fileNameFrom(null, "resume.pdf")).toBe("resume.pdf");
  });
});

describe("the note on the application", () => {
  it("says where and how much, never the values unless asked to keep the answers", () => {
    expect(fillNote({ host: "jobs.lever.co", filled: 12, review: 2, attached: ["resume", "letter"], answers: [] })).toBe(
      "Filled the application form on jobs.lever.co with Dossier: 12 fields, 2 left to check or fill by hand. Attached the tailored resume and the cover letter. Dossier doesn't submit forms: check it was sent.",
    );
    expect(fillNote({ host: "jobs.lever.co", filled: 1, review: 0, attached: [], answers: [{ question: "Why us?", answer: "The product." }] })).toContain("Answers given:\n\nWhy us?\nThe product.");
    expect(fillNote({ host: "x", filled: 1, review: 0, attached: [], answers: [{ question: "Q", answer: "a".repeat(6000) }] })).toHaveLength(5000);
    expect(HOST.test("boards.greenhouse.io")).toBe(true);
    expect(HOST.test("localhost:3000")).toBe(true);
    expect(HOST.test("evil.com/<script>")).toBe(false);
  });
});

describe("the bookmarklet", () => {
  it("is built from the current code: run `yarn bookmarklet` after changing it", async () => {
    const code = await buildBookmarkletCode();
    expect(code).toBe(BOOKMARKLET_CODE);
    // A Windows checkout may have turned its line ends into CRLF.
    expect(readFileSync(GENERATED_FILE, "utf8").replace(/\r\n/g, "\n")).toBe(generatedModule(code));
  }, 30_000);

  it("stays a reasonable size, and ASCII", () => {
    // Browsers keep bookmarks of 64 KB, as written in them.
    expect(BOOKMARKLET_CODE.length).toBeLessThan(36_000);
    expect(bookmarkletHref("https://dossier.example:8443", "k").length).toBeLessThan(60_000);
    expect(/^[\x20-\x7e]*$/.test(BOOKMARKLET_CODE)).toBe(true);
  });

  it("has nothing in it that sends a form", () => {
    // A form's submit() appears only to be held while it fills (fill.ts, withSubmitGuard).
    expect(BOOKMARKLET_CODE).not.toMatch(/submit\(|requestSubmit|\.submit\b(?!=)/);
    expect(BOOKMARKLET_CODE).not.toMatch(/["']Enter["']|keyCode:13|\bkey:"Enter"/);
  });

  it("is a javascript: link with the address and key, escaped so the browser decodes it back", () => {
    const href = bookmarkletHref("https://dossier.example:8443", "key-1");
    expect(href.startsWith("javascript:(()=>{const%20DOSSIER_FILL={")).toBe(true);
    expect(href).not.toMatch(/[\s#]/);
    const script = decodeURIComponent(href.slice("javascript:".length));
    expect(script).toContain(`const DOSSIER_FILL={"origin":"https://dossier.example:8443","key":"key-1"};`);
    expect(script.endsWith("})()")).toBe(true);
    expect(() => new Function(script)).not.toThrow();
  });
});

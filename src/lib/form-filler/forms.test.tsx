import { afterEach, describe, expect, it, vi } from "vitest";

import { clearHighlights, fillField, highlight } from "./fill";
import { ANSWERS, ASHBY, ASHBY_REAL, BAMBOOHR, GREENHOUSE, GREENHOUSE_REACT, JOIN, LEVER, PERSONIO, SPANISH, TEAMTAILOR, WORKABLE, WORKDAY } from "./forms.test-data";
import { planFill, type Answers, type PlannedField } from "./match";
import { scanDocument } from "./scan";
import type { ScannedField } from "./types";

// (Xperia fork) The form filler on sample forms of the career sites it's
// for: what it reads, what it answers, what it leaves alone, and filling.

function load(html: string, { answers = ANSWERS, lang = "en" }: { answers?: Answers; lang?: string } = {}) {
  document.body.innerHTML = html;
  const scan = scanDocument(document);
  const plan = planFill(scan.fields, answers, lang);
  const find = (label: string): { field: ScannedField; row: PlannedField; controls: Element[] } => {
    const index = scan.fields.findIndex((field) => field.label === label);
    if (index < 0) throw new Error(`No field labelled "${label}" in ${JSON.stringify(scan.fields.map((field) => field.label))}`);
    return { field: scan.fields[index], row: plan[index], controls: scan.controls[index] };
  };
  /** "status key value" for a field, short to compare. */
  const at = (label: string) => {
    const { row } = find(label);
    const key = row.classification.type === "answer" || row.classification.type === "eeo" ? row.classification.key : row.classification.type;
    return `${row.status} ${key}${row.value ? ` ${row.value}` : ""}`;
  };
  return { scan, plan, find, at };
}

afterEach(() => {
  document.body.innerHTML = "";
  document.documentElement.lang = "";
});

describe("reading forms", () => {
  it("reads Greenhouse: labels, file inputs behind buttons, and no CAPTCHA, hidden or submit fields", () => {
    const { scan, at, find } = load(GREENHOUSE);
    expect(scan.fields.map((field) => field.label)).toEqual([
      "First Name",
      "Last Name",
      "Email",
      "Phone",
      "Resume/CV",
      "Cover Letter",
      "LinkedIn Profile",
      "Website",
      "How did you hear about this job?",
      "Are you legally authorized to work in Spain?",
      "Will you now or in the future require sponsorship for employment visa status?",
      "Why do you want to work at Acme?",
      "Gender",
      "Race",
      "Veteran Status",
      "Disability Status",
    ]);
    expect(find("First Name").field).toMatchObject({ kind: "text", required: true, name: "job_application[first_name]" });
    expect(find("Gender").field.options).toEqual(["Male", "Female", "Decline To Self Identify"]);
    expect(find("Gender").field.section).toBe("U.S. Equal Employment Opportunity Commission (EEOC)");

    expect(at("First Name")).toBe("fill firstName Ada");
    expect(at("Last Name")).toBe("fill lastName Example");
    expect(at("Email")).toBe("fill email ada@example.com");
    expect(at("Phone")).toBe("fill phone +34 600 000 000");
    expect(at("Resume/CV")).toBe("fill resumeFile resume");
    expect(at("Cover Letter")).toBe("fill coverLetterFile letter");
    expect(at("LinkedIn Profile")).toBe("fill linkedin https://www.linkedin.com/in/ada-example");
    expect(at("Website")).toBe("fill portfolio https://ada.example.com");
    expect(at("How did you hear about this job?")).toBe("fill howDidYouHear LinkedIn");
    // A work permit depends on the job's country: filled from the saved answer, for the user to check.
    expect(at("Are you legally authorized to work in Spain?")).toBe("review workAuthorization Yes");
    expect(at("Will you now or in the future require sponsorship for employment visa status?")).toBe("review sponsorship No");
    expect(at("Why do you want to work at Acme?")).toBe("empty question");
    expect(find("Why do you want to work at Acme?").row.draftable).toBe(true);
    // No saved answers: the diversity questions are left alone.
    for (const label of ["Gender", "Race", "Veteran Status", "Disability Status"]) expect(find(label).row.status).toBe("skip");
  });

  it("answers the diversity questions only with what the user saved", () => {
    const { at } = load(GREENHOUSE, { answers: { ...ANSWERS, eeo: { gender: "Decline to self-identify", veteran: "I don't wish to answer" } } });
    expect(at("Gender")).toBe("review gender Decline To Self Identify");
    expect(at("Veteran Status")).toBe("review veteran I don't wish to answer");
    expect(at("Race")).toBe("skip ethnicity");
    expect(at("Disability Status")).toBe("skip disability");
  });

  it("reads Lever: labels that wrap the field, radio questions and the comments box", () => {
    const { at, find } = load(LEVER);
    expect(at("Resume/CV")).toBe("fill resumeFile resume");
    expect(at("Full name")).toBe("fill fullName Ada Example");
    expect(at("Email")).toBe("fill email ada@example.com");
    expect(at("Current company")).toBe("fill currentCompany Example Labs");
    expect(at("LinkedIn URL")).toBe("fill linkedin https://www.linkedin.com/in/ada-example");
    expect(at("GitHub URL")).toBe("fill github https://github.com/ada-example");
    expect(at("Portfolio URL")).toBe("fill portfolio https://ada.example.com");
    expect(find("Are you willing to relocate?").field).toMatchObject({ kind: "radio", options: ["Yes", "No"] });
    expect(at("Are you willing to relocate?")).toBe("fill relocate Yes");
    // Its placeholder asks for a cover letter.
    expect(at("Additional information")).toBe("fill coverLetterText Dear hiring team,\n\nI would like to join you.\n\nKind regards,\nAda Example");
    expect(at("Gender")).toBe("skip gender");
  });

  it("reads Ashby: a location combobox is typed for the user to pick a suggestion", () => {
    const { at } = load(ASHBY);
    expect(at("Name")).toBe("fill fullName Ada Example");
    expect(at("Resume")).toBe("fill resumeFile resume");
    expect(at("Location")).toBe("review location Valencia, Spain");
    expect(at("LinkedIn")).toBe("fill linkedin https://www.linkedin.com/in/ada-example");
    expect(at("What's your notice period?")).toBe("fill noticePeriod 30 days");
  });

  it("reads Greenhouse's job boards: dropdowns of their own, and what's chosen or required in them", () => {
    const { scan, at, find } = load(GREENHOUSE_REACT);
    expect(scan.fields.map((field) => `${field.kind} ${field.label}${field.required ? " *" : ""}`)).toEqual([
      "text First Name *",
      "text Last Name *",
      "text Email *",
      "combobox Country",
      "tel Phone",
      "combobox Location (City) *",
      "file Resume/CV *",
      "combobox Are you open to relocation for this role? *",
      "combobox How many years of experience do you have with Kubernetes? *",
      "combobox Will you now or in the future require visa sponsorship? *",
      'text What is the address from which you plan on working? If you would need to relocate, please type "relocating to ____". *',
    ]);
    expect(at("First Name")).toBe("fill firstName Ada");
    expect(at("Country")).toBe("review country Spain");
    expect(at("Location (City)")).toBe("review city Valencia, Spain");
    expect(at("Resume/CV")).toBe("fill resumeFile resume");
    expect(at("Are you open to relocation for this role?")).toBe("review relocate Yes");
    expect(at("How many years of experience do you have with Kubernetes?")).toBe("empty skillYears");
    // Its input is empty, but the page shows “No” chosen.
    expect(find("Will you now or in the future require visa sponsorship?").row).toMatchObject({ status: "skip", why: "Already filled on the page." });
    expect(at('What is the address from which you plan on working? If you would need to relocate, please type "relocating to ____".')).toBe("empty question");
    expect(JSON.stringify(scan.fields)).not.toContain('"No"');
  });

  it("reads Ashby's own yes-or-no buttons and boxes, and leaves the file that fills the page in alone", () => {
    const { scan, at, find } = load(ASHBY_REAL);
    expect(scan.fields.map((field) => `${field.kind} ${field.label}${field.required ? " *" : ""}`)).toEqual([
      "file Autofill from resume Upload your resume here to autofill key application fields.",
      "text Name *",
      "file Resume *",
      "buttons Are you willing to relocate? *",
      "checkboxes Which languages do you speak?",
      "checkboxes Which of the following communities do you belong to?",
    ]);
    expect(scan.fields.map((_, index) => `${scan.fields[index].options.join("/")}`)).toEqual(["", "", "", "Yes/No", "English/Spanish/French", "Veteran/Parent"]);
    expect(find("Are you willing to relocate?").field).toMatchObject({ name: "q1", hasValue: false, multiple: false });
    expect(at("Autofill from resume Upload your resume here to autofill key application fields.")).toBe("skip unknown");
    expect(at("Resume")).toBe("fill resumeFile resume");
    expect(at("Are you willing to relocate?")).toBe("fill relocate Yes");
    expect(find("Which of the following communities do you belong to?").row).toMatchObject({ status: "skip", classification: { type: "sensitive" } });
  });

  it("reads radios that aren't inputs, and no buttons that aren't an answer", () => {
    document.body.innerHTML = `
      <nav><button aria-pressed="true">English</button><button aria-pressed="false">Spanish</button></nav>
      <div role="toolbar" aria-label="Text"><button aria-pressed="false">Bold</button><button aria-pressed="false">Italic</button></div>
      <div><p>Your application</p><button aria-pressed="false">Save for later</button><button aria-pressed="false">Apply</button></div>
      <div><button aria-pressed="false">Show hints</button></div>
      <div><p>Level</p>${["A1", "A2", "B1", "B2", "C1", "C2", "None"].map((level) => `<button aria-pressed="false">${level}</button>`).join("")}</div>
      <div role="radiogroup" aria-label="Do you have a driving licence?" aria-required="true"><button type="button" role="radio" aria-checked="true" id="y"></button><label for="y">Yes</label><input type="radio" aria-hidden="true" tabindex="-1" name="l" value="yes"><button type="button" role="radio" aria-checked="false" id="n"></button><label for="n">No</label></div>
      <div><p>Does a work trip bother you?</p><button aria-pressed="false">Does not apply</button><button aria-pressed="false">A little</button></div>`;
    const { fields } = scanDocument(document);
    expect(fields.map(({ kind, label, options, hasValue, required }) => ({ kind, label, options, hasValue, required }))).toEqual([
      { kind: "buttons", label: "Do you have a driving licence?", options: ["Yes", "No"], hasValue: true, required: true },
      { kind: "buttons", label: "Does a work trip bother you?", options: ["Does not apply", "A little"], hasValue: false, required: false },
    ]);
  });

  it("marks as required what the page only says in words, without taking it for the label", () => {
    const label = (text: string, attributes = "") => {
      document.body.innerHTML = `<label for="x">${text}</label><input id="x" ${attributes}>`;
      const [field] = scanDocument(document).fields;
      return `${field.label}${field.required ? " *" : ""}`;
    };
    expect(label(`Are you based in Chicago? <span>Required</span>`)).toBe("Are you based in Chicago? *");
    expect(label(`Nombre <small>Obligatorio</small>`)).toBe("Nombre *");
    expect(label("Email (required)")).toBe("Email *");
    expect(label("Phone ✱")).toBe("Phone *");
    expect(label("City")).toBe("City");
    expect(label("City", `aria-required="true"`)).toBe("City *");
    // The word is part of these.
    expect(label("Visa sponsorship required")).toBe("Visa sponsorship required");
    expect(label("Phone (not required)")).toBe("Phone (not required)");
  });

  it("keeps boxes of different questions apart", () => {
    document.body.innerHTML = `<fieldset><legend>About you</legend><label><input type="checkbox" name="a"> I have a car</label><label><input type="checkbox" name="b"> I can travel</label><label for="c">City</label><input id="c"></fieldset>`;
    expect(scanDocument(document).fields.map((field) => `${field.kind} ${field.label}`)).toEqual(["checkbox I have a car", "checkbox I can travel", "text City"]);
  });

  it("reads Workable: autocomplete hints, aria-labelledby and the consent box", () => {
    const { at, find } = load(WORKABLE);
    expect(at("First name")).toBe("fill firstName Ada");
    expect(at("Last name")).toBe("fill lastName Example");
    expect(at("Headline (Optional)")).toBe("fill headline Backend engineer");
    expect(at("Phone")).toBe("fill phone +34 600 000 000");
    expect(at("Address (Optional)")).toBe("fill address Calle Ejemplo 1");
    expect(at("Resume")).toBe("fill resumeFile resume");
    expect(at("Summary (Optional)")).toBe("fill summary Backend engineer who builds payment systems.");
    expect(at("What are your salary expectations?")).toBe("fill salary 45000 EUR");
    expect(find("I have read and accept the privacy policy").row).toMatchObject({ status: "skip", classification: { type: "consent" } });
  });

  it("reads SmartRecruiters-style fields inside open shadow roots", () => {
    document.body.innerHTML = `<form><oc-first></oc-first><oc-email></oc-email></form>`;
    document.querySelector("oc-first")!.attachShadow({ mode: "open" }).innerHTML = `<label for="fn">First name</label><input id="fn" name="firstName">`;
    document.querySelector("oc-email")!.attachShadow({ mode: "open" }).innerHTML = `<label for="em">Email</label><input id="em" type="email">`;
    const scan = scanDocument(document);
    expect(planFill(scan.fields, ANSWERS).map((row) => row.value)).toEqual(["Ada", "ada@example.com"]);
  });

  it("reads Personio: a date input, a number for the salary, and which document goes where", () => {
    const { at } = load(PERSONIO);
    expect(at("Available from")).toBe("fill startDate 2027-01-15");
    expect(at("Salary expectations")).toBe("review salary 45000");
    expect(at("CV")).toBe("fill resumeFile resume");
    expect(at("Cover letter")).toBe("fill coverLetterFile letter");
    expect(at("Other documents")).toBe("empty unknown");
  });

  it("reads Teamtailor: the letter in a text box and a yes-or-no about the licence", () => {
    const { at, find } = load(TEAMTAILOR);
    expect(at("Cover letter")).toBe(`fill coverLetterText ${ANSWERS.text.coverLetterText}`);
    expect(at("Do you have a valid driver's license?")).toBe("fill drivingLicence Yes");
    expect(find("I agree that my data may be processed for this application").row.status).toBe("skip");
  });

  it("reads Workday: data-automation-id names, and leaves its own questions and custom dropdowns to the user", () => {
    const { scan, at } = load(WORKDAY);
    expect(at("First Name")).toBe("fill firstName Ada");
    expect(at("Email Address")).toBe("fill email ada@example.com");
    expect(at("Address Line 1")).toBe("fill address Calle Ejemplo 1");
    expect(at("City")).toBe("fill city Valencia");
    expect(at("Postal Code")).toBe("empty postalCode");
    expect(at("Phone Number")).toBe("fill phone +34 600 000 000");
    expect(at("Have you previously worked for Acme?")).toBe("empty unknown");
    // The country is a button of Workday's own, not a form field.
    expect(scan.fields.some((field) => field.label === "Country")).toBe(false);
  });

  it("reads BambooHR: start date as text for the user to check, and never guesses a referrer", () => {
    const { at } = load(BAMBOOHR);
    expect(at("Date Available")).toBe("review startDate 2027-01-15");
    expect(at("Desired Pay")).toBe("fill salary 45000 EUR");
    expect(at("Website, Blog, or Portfolio")).toBe("fill portfolio https://ada.example.com");
    expect(at("LinkedIn Profile URL")).toBe("fill linkedin https://www.linkedin.com/in/ada-example");
    expect(at("Who referred you for this position?")).toBe("empty unknown");
  });

  it("reads join.com: aria-label and text beside a field without a label", () => {
    const { at } = load(JOIN);
    expect(at("First name")).toBe("fill firstName Ada");
    expect(at("Phone number")).toBe("fill phone +34 600 000 000");
    expect(at("Salary expectations (gross per year)")).toBe("fill salary 45000 EUR");
  });

  it("reads a Spanish form", () => {
    const { scan, at, find } = load(SPANISH, { lang: "es" });
    expect(at("Nombre")).toBe("fill firstName Ada");
    expect(at("Apellidos")).toBe("fill lastName Example");
    expect(at("Correo electrónico")).toBe("fill email ada@example.com");
    expect(at("Teléfono móvil")).toBe("fill phone +34 600 000 000");
    expect(at("Ciudad de residencia")).toBe("fill city Valencia");
    expect(at("Provincia")).toBe("empty unknown");
    // Dates as Spanish forms write them, to check.
    expect(at("Fecha de nacimiento")).toBe("review dob 15/03/1990");
    expect(at("Sexo")).toBe("skip gender");
    expect(at("Nivel de inglés")).toBe("review languageLevel Avanzado");
    expect(at("¿Tienes carné de conducir?")).toBe("fill drivingLicence Sí");
    expect(at("¿Cómo nos has conocido?")).toBe("fill howDidYouHear LinkedIn");
    expect(at("Pretensión salarial bruta anual")).toBe("fill salary 45000 EUR");
    expect(at("Disponibilidad de incorporación")).toBe("review startDate 15/01/2027");
    expect(find("Carta de presentación").row.classification).toEqual({ type: "answer", key: "coverLetterText" });
    expect(at("Adjunta tu CV")).toBe("fill resumeFile resume");
    expect(at("¿Por qué quieres trabajar con nosotros?")).toBe("empty question");
    expect(find("He leído y acepto la política de privacidad").row.status).toBe("skip");
    // The hidden honeypot is never read.
    expect(scan.fields.some((field) => field.name === "website")).toBe(false);
  });

  it("leaves fields the page already filled, and never sends their values", () => {
    document.body.innerHTML = `<label for="a">First name</label><input id="a" value="Someone"><label for="b">Email</label><input id="b" type="email">`;
    const scan = scanDocument(document);
    expect(scan.fields[0]).toMatchObject({ hasValue: true });
    expect(JSON.stringify(scan.fields)).not.toContain("Someone");
    expect(planFill(scan.fields, ANSWERS)[0]).toMatchObject({ status: "skip", why: "Already filled on the page." });
  });

  it("reads same-site frames and names other sites' frames with forms", () => {
    document.body.innerHTML = `<iframe id="same"></iframe><iframe src="https://boards.greenhouse.io/embed/job_app?for=acme&amp;token=4012345"></iframe><iframe src="https://www.youtube.com/embed/x"></iframe>`;
    const frame = document.getElementById("same") as HTMLIFrameElement;
    frame.contentDocument!.body.innerHTML = `<label for="e">Email</label><input id="e" type="email">`;
    const scan = scanDocument(document);
    expect(scan.fields.map((field) => field.label)).toEqual(["Email"]);
    expect(scan.frames).toEqual([{ host: "boards.greenhouse.io", url: "https://boards.greenhouse.io/embed/job_app?for=acme&token=4012345" }]);
  });
});

describe("filling", () => {
  it("fills text the way React notices: through the prototype's setter, then input and change", async () => {
    document.body.innerHTML = `<label for="a">First name</label><input id="a">`;
    const input = document.getElementById("a") as HTMLInputElement;
    // React keeps the last value it set on the element itself, and only reports a change when the real value differs.
    const native = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!;
    let tracked = "";
    Object.defineProperty(input, "value", {
      configurable: true,
      get: () => native.get!.call(input),
      set: (value: string) => {
        tracked = value;
        native.set!.call(input, value);
      },
    });
    const changes: string[] = [];
    input.addEventListener("input", () => {
      if (input.value !== tracked) changes.push(input.value);
    });
    const events: string[] = [];
    for (const type of ["input", "change", "blur", "focusout"]) input.addEventListener(type, () => events.push(type));

    expect(await fillField("text", [input], { id: "f0", value: "Ada", review: false })).toEqual({ id: "f0", ok: true });
    expect(input.value).toBe("Ada");
    expect(changes).toEqual(["Ada"]);
    expect(events).toEqual(["input", "change", "blur", "focusout"]);
  });

  it("picks options by their text, ticks radios and boxes with a click, and never unticks a group's boxes", async () => {
    const { find } = load(SPANISH, { lang: "es" });
    const english = find("Nivel de inglés");
    expect((await fillField("select", english.controls, { id: english.row.id, value: "Avanzado", review: true })).ok).toBe(true);
    expect((english.controls[0] as HTMLSelectElement).selectedOptions[0].text).toBe("Avanzado");

    const licence = find("¿Tienes carné de conducir?");
    const clicks = vi.fn();
    licence.controls[0].addEventListener("click", clicks);
    expect((await fillField("radio", licence.controls, { id: licence.row.id, value: "Sí", review: false })).ok).toBe(true);
    expect((licence.controls[0] as HTMLInputElement).checked).toBe(true);
    expect(clicks).toHaveBeenCalledTimes(1);

    expect(await fillField("select", english.controls, { id: english.row.id, value: "Fluent", review: false })).toEqual({ id: english.row.id, ok: false, why: "That option isn't there." });
  });

  it("checks boxes in a group by their labels", async () => {
    document.body.innerHTML = `<fieldset><legend>Languages</legend><label><input type="checkbox" name="lang" value="en"> English</label><label><input type="checkbox" name="lang" value="es"> Spanish</label><label><input type="checkbox" name="lang" value="fr"> French</label></fieldset>`;
    const scan = scanDocument(document);
    expect(scan.fields[0]).toMatchObject({ kind: "checkboxes", label: "Languages", options: ["English", "Spanish", "French"] });
    const [row] = planFill(scan.fields, ANSWERS);
    expect(row).toMatchObject({ status: "review", values: ["Spanish", "English"] });
    await fillField("checkboxes", scan.controls[0], { id: row.id, value: row.value, values: row.values, review: true });
    expect(scan.controls[0].map((box) => (box as HTMLInputElement).checked)).toEqual([true, true, false]);
  });

  it("outlines fields green or amber, a hidden file input on its visible wrapper, and clears the outlines", () => {
    const { find } = load(GREENHOUSE);
    const first = find("First Name").controls;
    const resume = find("Resume/CV").controls;
    highlight("text", first, "filled");
    highlight("file", resume, "empty");
    expect((first[0] as HTMLElement).style.outline).toContain("solid");
    const wrapper = resume[0].parentElement!;
    expect(wrapper.style.outline).toContain("dashed");
    expect(document.querySelectorAll("[data-dossier-fill]")).toHaveLength(2);
    clearHighlights(document);
    expect(document.querySelectorAll("[data-dossier-fill]")).toHaveLength(0);
    expect((first[0] as HTMLElement).style.outline).toBe("");
  });

  it("says when a field is gone", async () => {
    const { find } = load(ASHBY);
    const name = find("Name").controls;
    name[0].remove();
    expect(await fillField("text", name, { id: "f0", value: "Ada", review: false })).toEqual({ id: "f0", ok: false, why: "It's no longer on the page." });
  });
});

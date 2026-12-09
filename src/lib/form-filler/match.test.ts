import { describe, expect, it } from "vitest";

import { ANSWERS } from "./forms.test-data";
import { ANSWER_KEYS, ANSWER_LABELS, classifyField, countryNames, describe as describeField, EEO_KEYS, identWords, languageIn, levelOption, matchOption, normalize, planFill, yesNoOption } from "./match";
import type { ScannedField } from "./types";

const field = (overrides: Partial<ScannedField>): ScannedField => ({
  id: "f0",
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

const keyOf = (overrides: Partial<ScannedField>) => {
  const classification = classifyField(field(overrides));
  return classification.type === "answer" || classification.type === "eeo" ? classification.key : classification.type;
};

describe("reading labels", () => {
  it("normalizes case, accents and punctuation", () => {
    expect(normalize("¿Cómo nos CONOCISTE?")).toBe("como nos conociste");
    expect(identWords("job_application[first_name]")).toBe("job application first name");
    expect(identWords("legalNameSection_firstName")).toBe("legal name section first name");
  });

  it.each([
    ["First name", "firstName"],
    ["Given name", "firstName"],
    ["Nombre", "firstName"],
    ["Last name", "lastName"],
    ["Surname", "lastName"],
    ["Apellidos", "lastName"],
    ["Primer apellido", "firstSurname"],
    ["Segundo apellido", "secondSurname"],
    ["Full name", "fullName"],
    ["Nombre y apellidos", "fullName"],
    ["E-mail address", "email"],
    ["Correo electrónico", "email"],
    ["Mobile phone", "phone"],
    ["Teléfono", "phone"],
    ["Country code", "phoneCountryCode"],
    ["Prefijo", "phoneCountryCode"],
    ["Country", "country"],
    ["País", "country"],
    ["City", "city"],
    ["Localidad", "city"],
    ["Current location", "location"],
    ["Street address", "address"],
    ["Address line 2", "unknown"],
    ["Zip code", "postalCode"],
    ["LinkedIn profile", "linkedin"],
    ["GitHub", "github"],
    ["Personal website", "portfolio"],
    ["Current employer", "currentCompany"],
    ["Current job title", "currentTitle"],
    ["What is your current salary?", "unknown"],
    ["Salario actual", "unknown"],
    ["Expected salary", "salary"],
    ["Expectativas salariales", "salary"],
    ["Notice period", "noticePeriod"],
    ["Preaviso", "noticePeriod"],
    ["When can you start?", "startDate"],
    ["Fecha de incorporación", "startDate"],
    ["How many years of experience do you have with Go?", "yearsExperience"],
    ["Años de experiencia", "yearsExperience"],
    ["Do you have a driving licence?", "drivingLicence"],
    ["Permiso de conducir", "drivingLicence"],
    ["Are you willing to relocate to Berlin?", "relocate"],
    ["¿Estarías dispuesto a trasladarte?", "relocate"],
    ["Where did you hear about us?", "howDidYouHear"],
    ["¿Cómo te enteraste de esta oferta?", "howDidYouHear"],
    ["Who referred you?", "unknown"],
    ["Date of birth", "dob"],
    ["Highest degree", "education"],
    ["University", "school"],
    ["Languages", "languages"],
    ["Idiomas", "languages"],
    ["Position applied for", "desiredRole"],
  ])("“%s” is %s", (label, key) => {
    expect(keyOf({ label })).toBe(key);
  });

  it("knows the work permit questions, however long", () => {
    expect(keyOf({ label: "Are you legally authorized to work in the United States without restriction?", kind: "select" })).toBe("workAuthorization");
    expect(keyOf({ label: "Do you have a valid work permit for the EU?", kind: "radio" })).toBe("workAuthorization");
    expect(keyOf({ label: "Will you now or in the future require visa sponsorship?", kind: "select" })).toBe("sponsorship");
    expect(keyOf({ label: "¿Necesitas patrocinio de visado?", kind: "radio" })).toBe("sponsorship");
  });

  it("keeps a long question a question, though it mentions a company or a website", () => {
    expect(keyOf({ label: "What do you like about our company and our website?", kind: "textarea" })).toBe("question");
    expect(keyOf({ label: "Tell us about a project you are proud of and what you learned", kind: "text" })).toBe("question");
    expect(keyOf({ label: "Anything else?", kind: "select", options: ["Yes", "No"] })).toBe("unknown");
  });

  it("falls back on name, id, placeholder and type", () => {
    expect(keyOf({ name: "candidate[first_name]" })).toBe("firstName");
    expect(keyOf({ htmlId: "lastName" })).toBe("lastName");
    expect(keyOf({ placeholder: "you@example.com", kind: "email" })).toBe("email");
    expect(keyOf({ kind: "tel" })).toBe("phone");
    expect(keyOf({ label: "Postcode", autocomplete: "section-x postal-code" })).toBe("postalCode");
    expect(keyOf({ label: "Something", autocomplete: "given-name" })).toBe("firstName");
  });

  it("sets aside the diversity questions, other sensitive ones and consent", () => {
    expect(keyOf({ label: "Gender", kind: "select" })).toBe("gender");
    expect(keyOf({ label: "Sexo", kind: "radio" })).toBe("gender");
    expect(keyOf({ label: "Are you Hispanic/Latino?", kind: "select" })).toBe("ethnicity");
    expect(keyOf({ label: "Do you have a disability?", kind: "select" })).toBe("disability");
    expect(keyOf({ label: "Veteran status", kind: "select" })).toBe("veteran");
    expect(keyOf({ label: "Pronouns" })).toBe("sensitive");
    expect(keyOf({ label: "Sexual orientation", kind: "select" })).toBe("sensitive");
    expect(keyOf({ label: "Religion", kind: "select" })).toBe("sensitive");
    expect(keyOf({ label: "I agree to the privacy policy", kind: "checkbox" })).toBe("consent");
    expect(keyOf({ label: "Keep me in your talent pool for future opportunities", kind: "checkbox" })).toBe("consent");
    expect(keyOf({ label: "Acepto el tratamiento de mis datos", kind: "checkbox" })).toBe("consent");
    expect(keyOf({ label: "Accept", kind: "checkbox", name: "gdpr_consent" })).toBe("consent");
  });

  it("tells files apart", () => {
    expect(keyOf({ kind: "file", label: "Resume/CV" })).toBe("resumeFile");
    expect(keyOf({ kind: "file", label: "Upload" })).toBe("resumeFile");
    expect(keyOf({ kind: "file", label: "Cover letter" })).toBe("coverLetterFile");
    expect(keyOf({ kind: "file", name: "carta_motivacion" })).toBe("coverLetterFile");
    expect(keyOf({ kind: "file", label: "Profile photo" })).toBe("unknown");
  });

  it("finds a language and asks for its level", () => {
    expect(languageIn("Nivel de inglés")).toBe("english");
    expect(languageIn("German level")).toBe("german");
    expect(languageIn("Language")).toBeUndefined();
    expect(classifyField(field({ label: "English level", kind: "select" }))).toEqual({ type: "answer", key: "languageLevel", language: "english" });
    expect(classifyField(field({ label: "Español", kind: "select" }))).toEqual({ type: "answer", key: "languageLevel", language: "spanish" });
  });
});

describe("choosing options", () => {
  it("matches the same words, then a start, then whole words, else nothing", () => {
    expect(matchOption(["Yes", "No"], ["yes"])).toBe("Yes");
    expect(matchOption(["Sí", "No"], ["si"])).toBe("Sí");
    expect(matchOption(["Spain (+34)", "France (+33)"], ["Spain"])).toBe("Spain (+34)");
    expect(matchOption(["I am a protected veteran", "I am not a protected veteran"], ["protected veteran"])).toBe("I am a protected veteran");
    expect(matchOption(["Option A", "Option B"], ["yes"])).toBeNull();
  });

  it("answers yes or no only when the options say plainly", () => {
    expect(yesNoOption(["Yes, I am", "No, I am not"], true)).toBe("Yes, I am");
    expect(yesNoOption(["Yes, I am", "No, I am not"], false)).toBe("No, I am not");
    expect(yesNoOption(["I do not require sponsorship", "I require sponsorship"], false)).toBeNull();
  });

  it("finds a language level in English and Spanish words", () => {
    expect(levelOption(["Basic", "Intermediate", "Advanced", "Native"], "C1")).toBe("Advanced");
    expect(levelOption(["A1", "A2", "B1", "B2", "C1", "C2"], "B2")).toBe("B2");
    expect(levelOption(["Básico", "Intermedio", "Avanzado", "Nativo / Bilingüe"], "NATIVE")).toBe("Nativo / Bilingüe");
  });

  it("knows a country by its name in other languages", () => {
    expect(countryNames("Spain")).toEqual(expect.arrayContaining(["Spain", "España"]));
    expect(countryNames("Deutschland")).toEqual(expect.arrayContaining(["Germany", "Alemania"]));
    expect(countryNames("UK")).toContain("United Kingdom");
    expect(countryNames("Atlantis")).toEqual(["Atlantis"]);
    const plan = planFill([field({ label: "Country", kind: "select", options: ["Alemania", "España", "Francia"] })], ANSWERS);
    expect(plan[0]).toMatchObject({ status: "fill", value: "España" });
  });
});

describe("the plan", () => {
  it("names every answer for the window", () => {
    for (const key of [...ANSWER_KEYS, ...EEO_KEYS]) expect(ANSWER_LABELS[key]).toMatch(/^[A-Z]/);
    expect(describeField({ type: "answer", key: "languageLevel", language: "english" })).toBe("English level");
    expect(describeField({ type: "consent" })).toBe("Consent");
  });

  it("fills the first name in a Name beside a Surname", () => {
    const plan = planFill([field({ id: "f0", label: "Name" }), field({ id: "f1", label: "Surname" })], ANSWERS);
    expect(plan.map((row) => row.value)).toEqual(["Ada", "Example"]);
  });

  it("gives the number without its country code when the form asks for the code apart", () => {
    const plan = planFill(
      [field({ id: "f0", label: "Country code", kind: "select", options: ["+33", "+34", "+49"] }), field({ id: "f1", label: "Phone", kind: "tel" })],
      ANSWERS,
    );
    expect(plan.map((row) => row.value)).toEqual(["+34", "600000000"]);
  });

  it("leaves a work permit question empty, with the profile's note, when the user saved no answer", () => {
    const answers = { ...ANSWERS, yesNo: {}, notes: { workAuthorization: "Your profile says: “EU citizen”." } };
    const [row] = planFill([field({ label: "Are you authorized to work in Germany?", kind: "select", options: ["Yes", "No"] })], answers);
    expect(row).toMatchObject({ status: "empty", value: "" });
    expect(row.why).toContain("EU citizen");
  });

  it("marks what it can't be sure of for review, and cuts text to the field's length", () => {
    const answers = { ...ANSWERS, review: [...ANSWERS.review, "firstName" as const] };
    const plan = planFill([field({ id: "f0", label: "First name" }), field({ id: "f1", label: "Summary", kind: "textarea", maxLength: 10 }), field({ id: "f2", label: "Date of birth", kind: "date" })], answers);
    expect(plan[0]).toMatchObject({ status: "review", value: "Ada" });
    expect(plan[1]).toMatchObject({ status: "review", value: "Backend en" });
    expect(plan[2]).toMatchObject({ status: "review", value: "1990-03-15" });
  });

  it("leaves a field empty when the profile has nothing for it", () => {
    const answers = { ...ANSWERS, text: { ...ANSWERS.text, github: "" } };
    expect(planFill([field({ label: "GitHub" })], answers)[0]).toMatchObject({ status: "empty", value: "" });
    expect(planFill([field({ label: "Cover letter", kind: "file" })], { ...ANSWERS, files: { resume: true, coverLetter: false } })[0]).toMatchObject({ status: "empty" });
    expect(planFill([field({ label: "French level", kind: "select", options: ["Basic", "Fluent"] })], ANSWERS)[0]).toMatchObject({ status: "empty", why: "That language isn't in your profile." });
  });

  it("writes yes and no in the page's language in text fields", () => {
    expect(planFill([field({ label: "¿Tienes carné de conducir?" })], { ...ANSWERS, text: { ...ANSWERS.text, drivingLicence: "" } }, "es")[0].value).toBe("Sí");
    expect(planFill([field({ label: "Willing to relocate?" })], ANSWERS, "en")[0].value).toBe("Yes");
    expect(planFill([field({ label: "Willing to relocate", kind: "checkbox" })], ANSWERS)[0]).toMatchObject({ status: "fill", value: "true" });
  });
});

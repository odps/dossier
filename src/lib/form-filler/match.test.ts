import { describe, expect, it } from "vitest";

import { ANSWERS } from "./forms.test-data";
import { ANSWER_KEYS, ANSWER_LABELS, classifyField, countryNames, describe as describeField, EEO_KEYS, identWords, languageIn, levelOption, matchOption, normalize, normalizeExact, pickOption, planFill, yearsOption, yesNoOption } from "./match";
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
    ["How many years of experience do you have?", "yearsExperience"],
    ["How many years of experience do you have with Go?", "skillYears"],
    ["Años de experiencia", "yearsExperience"],
    ["Do you have a driving licence?", "drivingLicence"],
    ["Permiso de conducir", "drivingLicence"],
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
    expect(planFill([field({ label: "Do you have a driving licence?" })], { ...ANSWERS, text: { ...ANSWERS.text, drivingLicence: "" } }, "en")[0].value).toBe("Yes");
    expect(planFill([field({ label: "Willing to relocate", kind: "checkbox" })], ANSWERS)[0]).toMatchObject({ status: "fill", value: "true" });
  });
});

/** "status value" of one field's plan. */
const answer = (overrides: Partial<ScannedField>, answers = ANSWERS, lang = "en") => {
  const [row] = planFill([field(overrides)], answers, lang);
  return `${row.status} ${row.value}`.trim();
};
const YES_NO: Pick<ScannedField, "kind" | "options"> = { kind: "select", options: ["Yes", "No"] };
const SI_NO: Pick<ScannedField, "kind" | "options"> = { kind: "radio", options: ["Sí", "No"] };

// Questions of real forms that once got a false answer.
describe("years of experience", () => {
  const skilled = { ...ANSWERS, skillYears: [{ name: "Python", years: 3 }, { name: "AI/ML", years: 2 }, { name: "C", years: 6 }] };

  it.each([
    ["How many years of experience do you have with Kubernetes?", "Kubernetes"],
    ["How many years of experience do you have in AI/ML?", "AI/ML"],
    ["¿Cuántos años de experiencia tienes con Python?", "Python"],
    ["Años de experiencia en soporte", "soporte"],
    ["Years of Python experience", "Python"],
    ["How many years have you worked with C++?", "C++"],
    ["¿Cuántos años llevas trabajando con Node.js?", "Node.js"],
    ["How many years of professional experience do you have as a Data Engineer?", "Data Engineer"],
    ["Experience with React (years)", "React"],
    ["How many years have you worked at your current company?", "current company"],
  ])("“%s” asks for the years with “%s”", (label, subject) => {
    expect(classifyField(field({ label }))).toEqual({ type: "skillYears", subject });
    // Never the total.
    const [row] = planFill([field({ label })], { ...ANSWERS, skillYears: [] });
    expect(row).toMatchObject({ status: "empty", value: "", draftable: true });
    expect(row.why).toContain(subject);
  });

  it("answers with the years the profile says for exactly that skill, to check", () => {
    expect(answer({ label: "¿Cuántos años de experiencia tienes con Python?" }, skilled)).toBe("review 3");
    expect(answer({ label: "How many years of experience do you have in AI/ML?", kind: "number" }, skilled)).toBe("review 2");
    expect(answer({ label: "How many years of Python programming experience do you have?" }, skilled)).toBe("review 3");
    // Another skill, or more than one.
    expect(answer({ label: "How many years of experience do you have with C++?" }, skilled)).toBe("empty");
    expect(answer({ label: "How many years of experience do you have with Python and Django?" }, skilled)).toBe("empty");
    expect(describeField({ type: "skillYears", subject: "Python" })).toBe("Years with Python");
  });

  it("gives the total only to check, with the years that count in the note", () => {
    const answers = { ...ANSWERS, notes: { yearsExperience: "In the work this profile looks for: 17 months." } };
    const [row] = planFill([field({ label: "Total years of professional experience" })], answers);
    expect(row).toMatchObject({ status: "review", value: "8" });
    expect(row.why).toContain("17 months");
    expect(answer({ label: "Años de experiencia", kind: "number" })).toBe("review 8");
    expect(answer({ label: "Experience", name: "years_experience" })).toBe("review 8");
    expect(answer({ label: "Experience with Kubernetes", name: "years_experience" })).toBe("empty");
  });

  it("answers “relevant” years only with the work that counts", () => {
    const label = "How many years of relevant experience do you have?";
    expect(answer({ label }, { ...ANSWERS, relevantYears: 1 })).toBe("review 1");
    expect(answer({ label })).toBe("empty");
    expect(answer({ label: "How many years of experience do you have in a similar role?" }, { ...ANSWERS, relevantYears: 1 })).toBe("review 1");
  });

  it("chooses the range they fall in, and none on an edge", () => {
    expect(yearsOption(["0-2 years", "3-5 years", "6+ years"], 8)).toBe("6+ years");
    expect(yearsOption(["Menos de 1 año", "Entre 1 y 3 años", "Más de 3 años"], 3)).toBe("Entre 1 y 3 años");
    expect(yearsOption(["Menos de 1 año", "Entre 1 y 3 años", "Más de 3 años"], 4)).toBe("Más de 3 años");
    expect(yearsOption(["Less than 1", "1", "2", "Up to 5"], 1)).toBeNull();
    expect(yearsOption(["1-3", "3-5"], 3)).toBeNull();
    expect(yearsOption(["None", "1 or more"], 0)).toBe("None");
    expect(yearsOption(["Junior", "Senior"], 3)).toBeNull();
    expect(answer({ label: "Years of experience", kind: "select", options: ["0-2", "3-5", "6-10", "10+"] })).toBe("review 6-10");
    expect(answer({ label: "Years of experience", kind: "select", options: ["Junior", "Senior"] })).toBe("empty");
  });

  it("takes “at least 3 years” for what it is, a yes or no the total doesn't answer", () => {
    expect(answer({ label: "Do you have at least 3 years of experience with Kubernetes?", ...YES_NO })).toBe("empty");
    expect(keyOf({ label: "Do you have 5+ years of experience?", kind: "text" })).toBe("question");
    expect(keyOf({ label: "How many years old are you?" })).toBe("sensitive");
  });
});

describe("work permits, which way round", () => {
  // Needs no visa and may work there.
  it.each([
    ["Can you work in Spain without requiring visa sponsorship?", "Yes"],
    ["Are you able to work in the EU without a visa?", "Yes"],
    ["Are you legally authorized to work in Spain without sponsorship?", "Yes"],
    ["Will you now or in the future require our support with your work authorization?", "No"],
    ["Do you require a work permit to work in Spain?", "No"],
    ["Will you now or in the future require sponsorship for employment visa status?", "No"],
    ["Do you need a visa to work in Germany?", "No"],
    ["Is a visa required for you to work here?", "No"],
    ["I do not require sponsorship", "Yes"],
    ["Are you legally authorized to work in Spain?", "Yes"],
    ["Do you have the right to work in the UK?", "Yes"],
  ])("“%s”: %s", (label, expected) => {
    expect(answer({ label, ...YES_NO })).toBe(`review ${expected}`);
    const needsIt = { ...ANSWERS, yesNo: { workAuthorization: false, sponsorship: true } };
    expect(answer({ label, ...YES_NO }, needsIt)).toBe(`review ${expected === "Yes" ? "No" : "Yes"}`);
    // Nothing saved: nothing said.
    expect(answer({ label, ...YES_NO }, { ...ANSWERS, yesNo: {} })).toBe("empty");
  });

  it.each([
    ["¿Necesitas permiso de trabajo?", "No"],
    ["¿Necesitas patrocinio de visado para trabajar en España?", "No"],
    ["¿Puedes trabajar en España sin patrocinio de visado?", "Sí"],
    ["¿Puedes trabajar en la UE sin necesidad de visado?", "Sí"],
    ["¿Tienes permiso de trabajo en España?", "Sí"],
    ["No necesito visado", "Sí"],
  ])("“%s”: %s", (label, expected) => {
    expect(answer({ label, ...SI_NO })).toBe(`review ${expected}`);
  });

  it.each([
    "¿Qué tipo de visa o permiso de trabajo tienes?",
    "What type of visa do you have?",
    "Which work permit do you hold?",
    "Do you have a valid visa?",
    "Visa status",
    "Work permit expiry date",
    "Are you authorized to work in Spain, or do you require sponsorship?",
    "Do you have a work permit or do you need one?",
    "Will you require sponsorship, or can you work without a visa?",
    "Are you unable to work here without sponsorship?",
    "Don't you need a visa?",
    "Can you work without a visa or would you need one?",
  ])("“%s” is the user's: neither answered nor drafted", (label) => {
    for (const kind of ["text", "select"] as const) {
      const [row] = planFill([field({ label, kind, options: kind === "select" ? ["Yes", "No"] : [] })], { ...ANSWERS, notes: { workAuthorization: "Your profile says: “EU citizen”." } });
      expect(row).toMatchObject({ status: "empty", value: "", draftable: false });
      expect(row.why).toContain("EU citizen");
    }
  });

  it("isn't asked by a question about the job that mentions sponsorship, and reads it from the name when there's no label", () => {
    expect(keyOf({ label: "Do you have experience managing event sponsorships?", kind: "textarea" })).toBe("question");
    expect(answer({ name: "requires_sponsorship", ...YES_NO })).toBe("review No");
    expect(answer({ label: "Work authorization", name: "q7", ...YES_NO })).toBe("review Yes");
    expect(answer({ label: "Do you need sponsorship? If yes, explain" })).toBe("empty");
    expect(answer({ label: "Do you need sponsorship? If yes, explain", ...YES_NO })).toBe("review No");
  });
});

describe("questions that only mention a rule's words", () => {
  it("never gives a starting date for travelling, shifts or an interview", () => {
    for (const label of ["¿Tienes disponibilidad para viajar?", "Disponibilidad para guardias", "Availability to travel", "What is your availability for on-call shifts?", "What's your availability for an interview?", "Disponibilidad horaria"]) {
      expect(answer({ label })).toBe("empty");
      expect(answer({ label, ...YES_NO })).toBe("empty");
    }
    expect(answer({ label: "When are you available to start?" })).toBe("review 2027-01-15");
    expect(answer({ label: "Disponibilidad de incorporación" }, ANSWERS, "es")).toBe("review 15/01/2027");
  });

  it("says it would relocate only where that's all it's asked, to choose", () => {
    expect(answer({ label: "Are you willing to relocate?", ...YES_NO })).toBe("fill Yes");
    expect(answer({ label: "¿Estarías dispuesto a trasladarte?", ...SI_NO })).toBe("fill Sí");
    expect(answer({ label: "Are you open to relocation for this role?", ...YES_NO })).toBe("fill Yes");
    // The profile doesn't say where to.
    expect(answer({ label: "Are you willing to relocate to Berlin?", ...YES_NO })).toBe("review Yes");
    for (const label of [
      "Are you currently based in Madrid or willing to relocate?",
      "Do you need relocation support?",
      "Would you need to relocate for this role?",
      "Are you willing to travel or relocate?",
    ])
      expect(answer({ label, ...YES_NO })).toBe("empty");
    const address = "What is the address from which you plan on working? If you would need to relocate, please type \"relocating to ____\".";
    expect(answer({ label: address })).toBe("empty");
    expect(answer({ label: address, kind: "combobox" })).toBe("empty");
    // Not a yes in a text field either.
    expect(keyOf({ label: "Willing to relocate?" })).toBe("question");
  });

  it("keeps a question in words a question, whatever it mentions", () => {
    for (const label of [
      "Tell us about a project on your GitHub you are proud of",
      "Which of your LinkedIn posts should we read, and what did you want to say with it?",
      "What would your colleagues say about you?",
      "Describe how your portfolio shows your way of working",
      "Are you willing to relocate, and what would you need from us for that?",
      "Why should we hire you, in place of a cover letter?",
      "What is your driving licence for?",
    ])
      expect(classifyField(field({ label, kind: "textarea" })), label).toEqual({ type: "question" });
    for (const label of [
      "How did you use GitHub at your last job?",
      "¿Has desarrollado alguna app móvil?",
      "How many email campaigns have you managed?",
      "How did you learn to program?",
      "How important is salary to you compared with growth?",
    ])
      expect(answer({ label }), label).toBe("empty");
    expect(answer({ label: "What is your LinkedIn profile URL?" })).toBe("fill https://www.linkedin.com/in/ada-example");
    expect(answer({ label: "¿Cuál es tu número de teléfono móvil?" })).toBe("fill +34 600 000 000");
    expect(answer({ label: "Mobile development" })).toBe("empty");
  });

  it("gives nobody else's details, nor a past job's, as the user's", () => {
    for (const label of ["Emergency contact phone", "Reference's email", "Name of your manager", "Previous employer", "Last company", "Preferred location", "Country of birth", "Lugar de nacimiento"]) expect(answer({ label }), label).toBe("empty");
    // A control of the user's own kind, worded the long way round.
    expect(answer({ label: "Email address of your manager", kind: "email" })).toBe("empty");
    expect(answer({ label: "Phone number of your previous manager", kind: "tel" })).toBe("empty");
    expect(answer({ label: "Correo electrónico de tu responsable", kind: "email" })).toBe("empty");
    expect(answer({ label: "Contact details of a reference" })).toBe("empty");
    expect(answer({ label: "Email address", kind: "email" })).toBe("fill ada@example.com");
  });

  it("leaves age, nationality and communities to the user, but not a region", () => {
    for (const label of ["Age", "Edad", "How old are you?", "Are you at least 18 years of age?", "Nationality", "Nacionalidad", "Are you an EU citizen?", "País de ciudadanía", "Communities", "Which of these communities do you belong to?", "¿A qué colectivos perteneces?", "Which groups do you identify with?"])
      expect(keyOf({ label, kind: "select" }), label).toBe("sensitive");
    expect(keyOf({ label: "Comunidad autónoma", kind: "select" })).toBe("unknown");
    expect(keyOf({ label: "Are you part of any open source communities?", kind: "textarea" })).toBe("question");
    // What the options say counts when the label doesn't.
    expect(keyOf({ label: "Select all that apply", kind: "checkboxes", options: ["Veteran", "Parent", "LGBTQ+"] })).toBe("sensitive");
  });

  it("knows a consent by its options, in any control, and no consent in a question about work", () => {
    expect(keyOf({ label: "Legal", kind: "checkboxes", options: ["I have read the privacy policy", "Send me news"] })).toBe("consent");
    expect(keyOf({ label: "Data", kind: "select", options: ["I agree", "I do not agree"] })).toBe("consent");
    expect(keyOf({ label: "Do you consent to the processing of your data?", kind: "combobox" })).toBe("consent");
    expect(keyOf({ label: "Privacy policy", kind: "buttons", options: ["Accept", "Decline"] })).toBe("consent");
    expect(keyOf({ label: "Signature" })).toBe("consent");
    expect(keyOf({ label: "I certify that the above is true. Type your name" })).toBe("consent");
    expect(keyOf({ label: "Do you have marketing experience?", kind: "radio", options: ["Yes", "No"] })).toBe("unknown");
  });

  it("gives the licence's type, and not for a licence and a car", () => {
    expect(answer({ label: "What driving licence do you have?" })).toBe("fill B");
    expect(answer({ label: "What driving licence do you have?" }, { ...ANSWERS, text: { ...ANSWERS.text, drivingLicence: "" } })).toBe("empty");
    expect(answer({ label: "Driving licence", kind: "select", options: ["None", "A", "B"] })).toBe("fill B");
    expect(answer({ label: "¿Tienes carné de conducir y vehículo propio?", ...SI_NO })).toBe("empty");
  });
});

describe("the files", () => {
  const files = (...labels: (string | Partial<ScannedField>)[]) =>
    planFill(
      labels.map((label, index) => field({ id: `f${index}`, kind: "file", ...(typeof label === "string" ? { label } : label) })),
      ANSWERS,
    ).map((row) => `${row.status} ${row.value}`.trim());

  it("leaves the one the page fills itself from alone, and attaches to the real one", () => {
    expect(files("Autofill from resume Upload your resume here to autofill key application fields.", "Resume")).toEqual(["skip", "fill resume"]);
    expect(files("Autocompletar con tu CV", { label: "CV", required: true })).toEqual(["skip", "fill resume"]);
    expect(files({ label: "Parse your resume", required: true })).toEqual(["empty"]);
  });

  it("takes a plain attachment for the resume only when it's the only file they ask for", () => {
    expect(files({ label: "Attachment", required: true }, "Cover letter")).toEqual(["fill resume", "fill letter"]);
    expect(files("Attachment")).toEqual(["empty"]);
    expect(files("Attachment", { label: "Resume", required: true })).toEqual(["empty", "fill resume"]);
    expect(files("Upload", "Upload")).toEqual(["empty", "empty"]);
    expect(files("Upload")).toEqual(["fill resume"]);
  });
});

describe("dropdowns of the site's own", () => {
  it("are never sure while nobody has seen their options", () => {
    expect(answer({ label: "Are you open to relocation for this role?", kind: "combobox" })).toBe("review Yes");
    expect(answer({ label: "Country", kind: "combobox" })).toBe("review Spain");
    expect(answer({ label: "Location (City)", kind: "combobox" })).toBe("review Valencia, Spain");
    expect(answer({ label: "English level", kind: "combobox" })).toBe("review C1");
    expect(answer({ label: "Spanish level", kind: "combobox" })).toBe("review Native");
    expect(answer({ label: "First name", kind: "combobox" })).toBe("review Ada");
    // With its options known, it's a list like any other; and so are buttons.
    expect(answer({ label: "Are you willing to relocate?", kind: "combobox", options: ["Yes", "No"] })).toBe("fill Yes");
    expect(answer({ label: "Are you willing to relocate?", kind: "buttons", options: ["Yes", "No"] })).toBe("fill Yes");
  });

  it("marks an option that isn't the very answer to check", () => {
    expect(answer({ label: "Country", kind: "select", options: ["Spain", "France"] })).toBe("fill Spain");
    expect(answer({ label: "Country", kind: "select", options: ["Spain (EU)", "France (EU)"] })).toBe("review Spain (EU)");
    // Several countries share a code: the user's own.
    const britain = { ...ANSWERS, text: { ...ANSWERS.text, phoneCountryCode: "+44", country: "United Kingdom" } };
    expect(answer({ label: "Country code", kind: "select", options: ["Guernsey (+44)", "Jersey (+44)", "United Kingdom (+44)"] }, britain)).toBe("review United Kingdom (+44)");
    expect(answer({ label: "Country code", kind: "select", options: ["Guernsey (+44)", "Jersey (+44)"] }, britain)).toBe("empty");
    expect(answer({ label: "Country code", kind: "select", options: ["Spain (+34)", "France (+33)"] })).toBe("review Spain (+34)");
  });

  it("reads yes and no only where one option says it", () => {
    expect(yesNoOption(["Yes, with sponsorship", "Yes, without sponsorship", "No"], true)).toBeNull();
    expect(yesNoOption(["Yes, with sponsorship", "Yes, without sponsorship", "No"], false)).toBe("No");
    expect(matchOption(["United States Minor Outlying Islands", "United States of America"], ["United States"])).toBe("United States of America");
  });

  it("picks on the page the one option that can be meant, and none when two can", () => {
    expect(pickOption(["No", "Yes"], "Yes")).toEqual({ option: "Yes", sure: true });
    expect(pickOption(["Sí", "No"], "Yes")).toEqual({ option: "Sí", sure: true });
    expect(pickOption(["Yes, with a visa", "Yes, without one", "No"], "Yes")).toBeNull();
    expect(pickOption(["No, never", "Yes, always"], "No")).toEqual({ option: "No, never", sure: false });
    expect(pickOption(["Alemania", "España"], "Spain")).toEqual({ option: "España", sure: true });
    expect(pickOption(["France +33", "Spain +34"], "Spain")).toEqual({ option: "Spain +34", sure: false });
    expect(pickOption(["United States +1", "Canada +1"], "+1")).toBeNull();
    expect(pickOption(["France +33", "Spain +34"], "+34")).toEqual({ option: "Spain +34", sure: false });
    expect(pickOption(["Basic", "Advanced", "Native"], "C1")).toEqual({ option: "Advanced", sure: false });
    const towns = ["Valencia, Carabobo, Venezuela", "Valencia, Comunidad Valenciana, España", "Valencia de Alcántara, Extremadura, España"];
    expect(pickOption(towns, "Valencia, Spain")).toEqual({ option: towns[1], sure: false });
    expect(pickOption([towns[0]], "Valencia, Spain")).toBeNull();
    // Signs tell options apart.
    expect(pickOption(["< 3 years", "> 3 years"], "> 3 years")).toEqual({ option: "> 3 years", sure: true });
    expect(pickOption(["C", "C#"], "C#")).toEqual({ option: "C#", sure: true });
    expect(pickOption(["Docker and Kubernetes", "Docker"], "Kubernetes")).toEqual({ option: "Docker and Kubernetes", sure: false });
    expect(pickOption(["Docker and Kubernetes", "Kubernetes and Helm"], "Kubernetes")).toBeNull();
    expect(pickOption(["Docker"], "")).toBeNull();
    expect(normalizeExact("≥ 3")).toBe("over 3");
  });
});

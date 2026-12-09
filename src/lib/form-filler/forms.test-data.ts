import type { Answers } from "./match";

// (Xperia fork) Application forms as the career sites mark them up, cut
// down to what the form filler reads, and a made-up candidate's answers.
// Nothing here is a real person's data.

export const ANSWERS: Answers = {
  text: {
    fullName: "Ada Example",
    firstName: "Ada",
    lastName: "Example",
    firstSurname: "Example",
    secondSurname: "",
    email: "ada@example.com",
    phone: "+34 600 000 000",
    phoneCountryCode: "+34",
    phoneNational: "600000000",
    city: "Valencia",
    country: "Spain",
    location: "Valencia, Spain",
    address: "Calle Ejemplo 1",
    linkedin: "https://www.linkedin.com/in/ada-example",
    github: "https://github.com/ada-example",
    portfolio: "https://ada.example.com",
    currentCompany: "Example Labs",
    currentTitle: "Backend Engineer",
    desiredRole: "Platform Engineer",
    headline: "Backend engineer",
    summary: "Backend engineer who builds payment systems.",
    salary: "45000 EUR",
    noticePeriod: "30 days",
    startDate: "2027-01-15",
    drivingLicence: "B",
    languages: "Spanish (Native), English (Advanced (C1))",
    yearsExperience: "8",
    education: "BSc Computer Science",
    school: "Example University",
    howDidYouHear: "LinkedIn",
    dob: "1990-03-15",
    coverLetterText: "Dear hiring team,\n\nI would like to join you.\n\nKind regards,\nAda Example",
  },
  yesNo: { workAuthorization: true, sponsorship: false, relocate: true, drivingLicence: true },
  languages: [
    { name: "Spanish", level: "NATIVE" },
    { name: "English", level: "C1" },
  ],
  eeo: {},
  review: ["dob"],
  files: { resume: true, coverLetter: true },
  notes: {},
};

export const GREENHOUSE = `
<form id="application_form">
  <div class="field"><label for="first_name">First Name <span class="asterisk">*</span></label><input type="text" id="first_name" name="job_application[first_name]" aria-required="true"></div>
  <div class="field"><label for="last_name">Last Name *</label><input type="text" id="last_name" name="job_application[last_name]"></div>
  <div class="field"><label for="email">Email *</label><input type="text" id="email" name="job_application[email]"></div>
  <div class="field"><label for="phone">Phone</label><input type="text" id="phone" name="job_application[phone]"></div>
  <div class="field"><label>Resume/CV *</label><button type="button">Attach</button><input type="file" id="resume" name="job_application[resume]" style="display:none"></div>
  <div class="field"><label>Cover Letter</label><button type="button">Attach</button><input type="file" id="cover_letter" name="job_application[cover_letter]" style="display:none"></div>
  <div class="field"><label for="q1">LinkedIn Profile</label><input type="text" id="q1" name="job_application[answers_attributes][0][text_value]"></div>
  <div class="field"><label for="q2">Website</label><input type="text" id="q2" name="job_application[answers_attributes][1][text_value]"></div>
  <div class="field"><label for="q3">How did you hear about this job?</label><input type="text" id="q3" name="job_application[answers_attributes][2][text_value]"></div>
  <div class="field"><label for="q4">Are you legally authorized to work in Spain?</label><select id="q4" name="job_application[answers_attributes][3][boolean_value]"><option value="">--</option><option value="1">Yes</option><option value="0">No</option></select></div>
  <div class="field"><label for="q5">Will you now or in the future require sponsorship for employment visa status?</label><select id="q5"><option value="">Please select</option><option value="1">Yes</option><option value="0">No</option></select></div>
  <div class="field"><label for="q6">Why do you want to work at Acme?</label><textarea id="q6" name="job_application[answers_attributes][5][text_value]"></textarea></div>
  <div id="eeoc_fields">
    <h3>U.S. Equal Employment Opportunity Commission (EEOC)</h3>
    <div class="field"><label for="gender">Gender</label><select id="gender" name="job_application[gender]"><option value="">Please select</option><option value="1">Male</option><option value="2">Female</option><option value="3">Decline To Self Identify</option></select></div>
    <div class="field"><label for="race">Race</label><select id="race" name="job_application[race]"><option value="">Please select</option><option value="1">Hispanic or Latino</option><option value="8">Decline To Self Identify</option></select></div>
    <div class="field"><label for="veteran">Veteran Status</label><select id="veteran" name="job_application[veteran_status]"><option value="">Please select</option><option value="1">I am not a protected veteran</option><option value="3">I don't wish to answer</option></select></div>
    <div class="field"><label for="disability">Disability Status</label><select id="disability" name="job_application[disability_status]"><option value="">Please select</option><option value="1">Yes, I have a disability</option><option value="3">I don't wish to answer</option></select></div>
  </div>
  <div class="g-recaptcha"><textarea id="g-recaptcha-response" name="g-recaptcha-response"></textarea></div>
  <input type="hidden" name="authenticity_token" value="token">
  <input type="submit" value="Submit Application">
</form>`;

export const LEVER = `
<form class="application-form">
  <ul>
    <li class="application-question"><label><div class="application-label">Resume/CV<span class="required">✱</span></div><div class="application-field"><input type="file" name="resume" id="resume-upload-input"></div></label></li>
    <li class="application-question"><label><div class="application-label">Full name<span class="required">✱</span></div><div class="application-field"><input type="text" name="name"></div></label></li>
    <li class="application-question"><label><div class="application-label">Email<span class="required">✱</span></div><div class="application-field"><input type="email" name="email"></div></label></li>
    <li class="application-question"><label><div class="application-label">Phone</div><div class="application-field"><input type="text" name="phone"></div></label></li>
    <li class="application-question"><label><div class="application-label">Current company</div><div class="application-field"><input type="text" name="org"></div></label></li>
    <li class="application-question"><label><div class="application-label">LinkedIn URL</div><div class="application-field"><input type="text" name="urls[LinkedIn]"></div></label></li>
    <li class="application-question"><label><div class="application-label">GitHub URL</div><div class="application-field"><input type="text" name="urls[GitHub]"></div></label></li>
    <li class="application-question"><label><div class="application-label">Portfolio URL</div><div class="application-field"><input type="text" name="urls[Portfolio]"></div></label></li>
    <li class="application-question custom-question"><div class="application-label">Are you willing to relocate?</div><ul><li><label><input type="radio" name="cards[abc][field0]" value="Yes"> Yes</label></li><li><label><input type="radio" name="cards[abc][field0]" value="No"> No</label></li></ul></li>
    <li class="application-question"><label><div class="application-label">Additional information</div><textarea name="comments" placeholder="Add a cover letter or anything else you want to share."></textarea></label></li>
    <li class="application-question"><label><div class="application-label">Gender</div><select name="eeo[gender]"><option value="">Select ...</option><option value="Male">Male</option><option value="Female">Female</option><option value="Decline to self-identify">Decline to self-identify</option></select></label></li>
  </ul>
</form>`;

export const ASHBY = `
<form>
  <div><label for="_systemfield_name">Name</label><input id="_systemfield_name" name="_systemfield_name" type="text" required></div>
  <div><label for="_systemfield_email">Email</label><input id="_systemfield_email" name="_systemfield_email" type="email" required></div>
  <div><label for="_systemfield_resume">Resume</label><input id="_systemfield_resume" name="_systemfield_resume" type="file"></div>
  <div><label for="a1b2c3">Location</label><input id="a1b2c3" role="combobox" aria-autocomplete="list" placeholder="Start typing…"></div>
  <div><label for="d4e5f6">LinkedIn</label><input id="d4e5f6" type="text"></div>
  <div><label for="g7h8i9">What's your notice period?</label><input id="g7h8i9" type="text"></div>
</form>`;

export const WORKABLE = `
<form data-ui="application-form">
  <div><label for="firstname">First name</label><input id="firstname" name="firstname" data-ui="firstname" autocomplete="given-name"></div>
  <div><label for="lastname">Last name</label><input id="lastname" name="lastname" autocomplete="family-name"></div>
  <div><label for="email">Email</label><input id="email" name="email" type="email"></div>
  <div><label for="headline">Headline (Optional)</label><input id="headline" name="headline"></div>
  <div><label for="phone">Phone</label><input id="phone" name="phone" type="tel"></div>
  <div><label for="address">Address (Optional)</label><input id="address" name="address"></div>
  <div><span id="cv-label">Resume</span><input type="file" aria-labelledby="cv-label" data-ui="resume" style="opacity:0"></div>
  <div><label for="summary">Summary (Optional)</label><textarea id="summary" name="summary"></textarea></div>
  <div><label for="QA_123">What are your salary expectations?</label><input id="QA_123" name="QA_123"></div>
  <label><input type="checkbox" name="gdpr" required> I have read and accept the privacy policy</label>
</form>`;

export const PERSONIO = `
<form>
  <label for="first_name">First name*</label><input id="first_name" name="first_name">
  <label for="last_name">Last name*</label><input id="last_name" name="last_name">
  <label for="email">Email*</label><input id="email" name="email" type="email">
  <label for="phone">Phone</label><input id="phone" name="phone">
  <label for="available_from">Available from</label><input id="available_from" name="available_from" type="date">
  <label for="salary_expectations">Salary expectations</label><input id="salary_expectations" name="salary_expectations" type="number">
  <label for="cv">CV</label><input id="cv" type="file" name="documents[cv]">
  <label for="cl">Cover letter</label><input id="cl" type="file" name="documents[cover-letter]">
  <label for="other">Other documents</label><input id="other" type="file" name="documents[other]">
</form>`;

export const TEAMTAILOR = `
<form>
  <div><label for="candidate_first_name">First name</label><input id="candidate_first_name" name="candidate[first_name]"></div>
  <div><label for="candidate_last_name">Last name</label><input id="candidate_last_name" name="candidate[last_name]"></div>
  <div><label for="candidate_email">Email</label><input id="candidate_email" name="candidate[email]" type="email"></div>
  <div><label for="candidate_phone">Phone</label><input id="candidate_phone" name="candidate[phone]" type="tel"></div>
  <div><label for="candidate_resume">Resume</label><input id="candidate_resume" name="candidate[resume]" type="file"></div>
  <div><label for="candidate_cover_letter">Cover letter</label><textarea id="candidate_cover_letter" name="candidate[cover_letter]"></textarea></div>
  <div><label for="q_licence">Do you have a valid driver's license?</label><select id="q_licence" name="candidate[answers][1]"><option value=""></option><option>Yes</option><option>No</option></select></div>
  <div><label><input type="checkbox" name="candidate[consent_given]"> I agree that my data may be processed for this application</label></div>
</form>`;

export const WORKDAY = `
<div data-automation-id="applyFlowMyInfoPage">
  <div data-automation-id="formField-legalNameSection_firstName"><label for="input-4">First Name<abbr title="required">*</abbr></label><input id="input-4" data-automation-id="legalNameSection_firstName" type="text" aria-required="true"></div>
  <div><label for="input-5">Last Name</label><input id="input-5" data-automation-id="legalNameSection_lastName" type="text"></div>
  <div><label for="input-6">Email Address</label><input id="input-6" data-automation-id="email" type="text"></div>
  <div><label for="input-7">Address Line 1</label><input id="input-7" data-automation-id="addressSection_addressLine1" type="text"></div>
  <div><label for="input-8">City</label><input id="input-8" data-automation-id="addressSection_city" type="text"></div>
  <div><label for="input-9">Postal Code</label><input id="input-9" data-automation-id="addressSection_postalCode" type="text"></div>
  <div><label for="input-10">Phone Number</label><input id="input-10" data-automation-id="phone-number" type="text"></div>
  <div><label id="country-label">Country</label><button type="button" aria-labelledby="country-label" aria-haspopup="listbox">Spain</button></div>
  <fieldset><legend>Have you previously worked for Acme?</legend><div><input type="radio" id="r1" name="prevWorker" value="true"><label for="r1">Yes</label></div><div><input type="radio" id="r2" name="prevWorker" value="false"><label for="r2">No</label></div></fieldset>
</div>`;

export const BAMBOOHR = `
<form>
  <label for="firstName">First Name</label><input id="firstName" name="firstName">
  <label for="lastName">Last Name</label><input id="lastName" name="lastName">
  <label for="email">Email</label><input id="email" name="email">
  <label for="phone">Phone</label><input id="phone" name="phone">
  <label for="dateAvailable">Date Available</label><input id="dateAvailable" name="dateAvailable" placeholder="mm/dd/yyyy">
  <label for="desiredPay">Desired Pay</label><input id="desiredPay" name="desiredPay">
  <label for="websiteUrl">Website, Blog, or Portfolio</label><input id="websiteUrl" name="websiteUrl">
  <label for="linkedinUrl">LinkedIn Profile URL</label><input id="linkedinUrl" name="linkedinUrl">
  <label for="referredBy">Who referred you for this position?</label><input id="referredBy" name="referredBy">
</form>`;

export const JOIN = `
<form>
  <input name="firstName" aria-label="First name">
  <input name="lastName" aria-label="Last name">
  <input name="email" type="email" aria-label="Email">
  <input name="phoneNumber" type="tel" aria-label="Phone number">
  <div><span>Salary expectations (gross per year)</span><input name="salaryExpectations"></div>
</form>`;

export const SPANISH = `
<form>
  <p><label for="nombre">Nombre *</label><input id="nombre" name="nombre"></p>
  <p><label for="apellidos">Apellidos *</label><input id="apellidos" name="apellidos"></p>
  <p><label for="correo">Correo electrónico</label><input id="correo" name="correo" type="email"></p>
  <p><label for="tel">Teléfono móvil</label><input id="tel" name="telefono" type="tel"></p>
  <p><label for="ciudad">Ciudad de residencia</label><input id="ciudad" name="ciudad"></p>
  <p><label for="provincia">Provincia</label><select id="provincia"><option value="">Selecciona</option><option>Madrid</option><option>Valencia</option></select></p>
  <p><label for="fnac">Fecha de nacimiento</label><input id="fnac" name="fecha_nacimiento" placeholder="dd/mm/aaaa"></p>
  <p><label for="sexo">Sexo</label><select id="sexo"><option value="">--</option><option>Hombre</option><option>Mujer</option><option>Prefiero no decirlo</option></select></p>
  <p><label for="ingles">Nivel de inglés</label><select id="ingles"><option value="">Selecciona</option><option>Básico</option><option>Intermedio</option><option>Avanzado</option><option>Nativo / Bilingüe</option></select></p>
  <fieldset><legend>¿Tienes carné de conducir?</legend><label><input type="radio" name="carne" value="si"> Sí</label><label><input type="radio" name="carne" value="no"> No</label></fieldset>
  <p><label for="como">¿Cómo nos has conocido?</label><select id="como"><option value="">Selecciona</option><option>LinkedIn</option><option>InfoJobs</option><option>Otros</option></select></p>
  <p><label for="salario">Pretensión salarial bruta anual</label><input id="salario" name="salario"></p>
  <p><label for="disp">Disponibilidad de incorporación</label><input id="disp" name="disponibilidad"></p>
  <p><label for="carta">Carta de presentación</label><textarea id="carta" name="carta"></textarea></p>
  <p><label for="cv">Adjunta tu CV</label><input type="file" id="cv" name="cv" accept=".pdf"></p>
  <p><label for="motivo">¿Por qué quieres trabajar con nosotros?</label><textarea id="motivo" name="motivo"></textarea></p>
  <p><label><input type="checkbox" name="privacidad" required> He leído y acepto la política de privacidad</label></p>
  <p style="display:none"><label for="hp">Leave this empty</label><input type="text" id="hp" name="website"></p>
</form>`;

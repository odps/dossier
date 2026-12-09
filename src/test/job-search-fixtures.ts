// Answers from job sources for the tests (E14), in each source's own shape,
// with made-up companies and people.

const ledgerly = {
  job_id: "aG9tZWQtZGVzaWduZXItbGVkZ2VybHk=",
  job_title: "Senior Product Designer, Payments",
  employer_name: "Ledgerly",
  employer_logo: "https://example.com/ledgerly.png",
  job_publisher: "LinkedIn",
  job_employment_type: "Full-time",
  job_apply_link: "https://www.linkedin.com/jobs/view/1234567890?utm_source=google_jobs_apply",
  job_apply_is_direct: false,
  apply_options: [
    { publisher: "LinkedIn", apply_link: "https://www.linkedin.com/jobs/view/1234567890?utm_source=google_jobs_apply", is_direct: false },
    { publisher: "Ledgerly Careers", apply_link: "https://careers.ledgerly.example/jobs/42", is_direct: true },
  ],
  job_description: "Ledgerly is hiring a Senior Product Designer for its payments team.\n\nYou'll design checkout flows.\n\n• 5+ years of product design\n• Figma",
  job_is_remote: false,
  job_posted_at_datetime_utc: "2026-09-30T08:00:00.000Z",
  job_posted_at_timestamp: 1790755200,
  // As JSearch writes it: in the country's language, with the publisher.
  job_location: "Hamburg     •  über LinkedIn",
  job_city: null,
  job_state: null,
  job_country: "DE",
  job_latitude: 53.55,
  job_longitude: 9.99,
  job_min_salary: 75000,
  job_max_salary: 90000,
  job_salary_currency: "EUR",
  job_salary_period: "YEAR",
  job_google_link: "https://www.google.com/search?q=jobs&ibp=htl;jobs#htidocid=abc",
};

const northwind = {
  job_id: "bm9ydGh3aW5kLXV4LXJlc2VhcmNo",
  job_title: "UX Researcher",
  employer_name: "Northwind Studio",
  job_publisher: "Indeed",
  job_apply_link: "https://de.indeed.com/viewjob?jk=abc123&from=serp",
  apply_options: [{ publisher: "Indeed", apply_link: "https://de.indeed.com/viewjob?jk=abc123&from=serp", is_direct: false }],
  job_description: "Northwind Studio is looking for a UX Researcher, fully remote within Germany.",
  job_is_remote: true,
  job_posted_at_datetime_utc: null,
  job_posted_at_timestamp: 1790582400,
  job_location: null,
  job_city: "Berlin",
  job_state: null,
  job_country: "DE",
  job_min_salary: null,
  job_max_salary: null,
  job_salary_currency: null,
  job_salary_period: null,
};

/** OpenWeb Ninja's search-v2: jobs and the next page's cursor under `data`. */
export const jsearchV2Page = {
  status: "OK",
  request_id: "c8f1b2a4-0000-4000-8000-000000000001",
  parameters: { query: "product designer in Hamburg", country: "de" },
  data: {
    jobs: [
      ledgerly,
      northwind,
      // Repeated across publishers: kept once.
      ledgerly,
      // Without an id: skipped.
      { job_title: "No id" },
    ],
    cursor: "CURSOR-PAGE-2",
  },
};

/** The last search-v2 page: no cursor. */
export const jsearchV2LastPage = { status: "OK", request_id: "r2", parameters: {}, data: { jobs: [northwind], cursor: null } };

/** What JSearch says to a key it doesn't know. */
export const jsearchKeyError = { status: "ERROR", request_id: "r4", error: { message: "Invalid API key", code: 401 } };

/** Adzuna's search, as its docs describe it: a snippet with HTML, the company and place as objects. */
export const adzunaPage = {
  __CLASS__: "Adzuna::API::Response::JobSearchResults",
  count: 45,
  mean: 61000,
  results: [
    {
      __CLASS__: "Adzuna::API::Response::Job",
      id: "4721394012",
      adref: "eyJhbGciOiJIUzI1NiJ9",
      title: "Senior <strong>Product Designer</strong> &amp; Researcher",
      description: "Ledgerly is hiring a <strong>Product Designer</strong> for its payments team…",
      created: "2026-09-29T09:15:00Z",
      redirect_url: "https://www.adzuna.de/land/ad/4721394012?se=abc&utm_medium=api&utm_source=dossier&v=1",
      company: { __CLASS__: "Adzuna::API::Response::Company", display_name: "Ledgerly GmbH" },
      location: { __CLASS__: "Adzuna::API::Response::Location", display_name: "Hamburg, Deutschland", area: ["Deutschland", "Hamburg"] },
      salary_min: 70000,
      salary_max: 85000,
      salary_is_predicted: "1",
      contract_time: "full_time",
      category: { label: "IT-Stellen", tag: "it-jobs" },
      latitude: 53.55,
      longitude: 9.99,
    },
    {
      id: 4721394013,
      title: "UX Researcher",
      description: null,
      created: "not a date",
      redirect_url: "javascript:alert(1)",
      company: null,
      location: { display_name: "Berlin" },
    },
    // Without an id: skipped.
    { title: "No id" },
  ],
};

/** The Arbeitsagentur's v6 search, as it answered on 3 October 2026 (company and address made up). */
export const arbeitsagenturPage = {
  ergebnisliste: [
    {
      stellenangebotsart: "ARBEIT",
      stellenangebotsTitel: "Softwareentwickler (m/w/d)",
      arbeitszeitVollzeit: true,
      stellenlokationen: [
        { adresse: { strasse: "Hafenstraße", plz: "20457", ort: "Hamburg", region: "HAMBURG", land: "DEUTSCHLAND" }, breite: 53.54, laenge: 10.0 },
        { adresse: { plz: "23552", ort: "Lübeck", region: "SCHLESWIG_HOLSTEIN", land: "DEUTSCHLAND" } },
        { adresse: { ort: "Hamburg" } },
      ],
      homeofficemoeglich: true,
      homeofficetyp: "ANGABE_IN_PROZENT",
      homeofficeprozent: 60,
      datumErsteVeroeffentlichung: "2026-09-28",
      firma: "Hafenlogik GmbH",
      referenznummer: "10001-1003486534-S",
      entfernung: 3,
      gehaltsspanneVon: 55000,
      gehaltsspanneBis: 68000,
    },
    {
      stellenangebotsTitel: "Remote Backend Developer",
      stellenlokationen: [],
      homeofficeprozent: 100,
      firma: "Nordlicht Software",
      referenznummer: "12265-0000912345-S",
      externeURL: "https://karriere.nordlicht.example/jobs/7",
      datumErsteVeroeffentlichung: null,
    },
    // Without a reference number: skipped.
    { stellenangebotsTitel: "No reference" },
  ],
  maxErgebnisse: 60,
  page: 1,
  size: 25,
  woOutput: { suchmittelpunkt: { lat: 53.55, lon: 9.99 } },
  facetten: {},
};

/** The Arbeitsagentur's v4 job details: the description in light Markdown. */
export const arbeitsagenturDetails = {
  stellenangebotsTitel: "Softwareentwickler (m/w/d)",
  stellenangebotsBeschreibung: "**Wer wir sind**\r\nHafenlogik baut Software für den Hafen.\r\n\r\n\r\n**Was du machst**\n- APIs bauen\n- Tests schreiben",
  referenznummer: "10001-1003486534-S",
};

/** FreeHire's agent search: full plain-text descriptions in the list. */
export const freehirePage = {
  data: [
    {
      public_slug: "senior-go-engineer-acme-1a2b",
      source: "greenhouse",
      title: "Senior Go Engineer",
      company: "Acme",
      location: "Remote — EU",
      url: "https://boards.greenhouse.io/acme/jobs/123",
      work_mode: "remote",
      posted_at: "2026-06-18T00:00:00Z",
      description: "Acme is hiring a Senior Go Engineer.\n\nYou'll build APIs.",
      enrichment: {
        salary_min: 90000,
        salary_max: 130000,
        salary_currency: "EUR",
        salary_period: "year",
      },
    },
    {
      public_slug: "ux-researcher-northwind",
      source: "lever",
      title: "UX Researcher",
      company: "Northwind Studio",
      location: "Berlin",
      url: "javascript:alert(1)",
      work_mode: "onsite",
      posted_at: "not a date",
      description: null,
      enrichment: null,
    },
    // Repeated slug: kept once.
    {
      public_slug: "senior-go-engineer-acme-1a2b",
      title: "Duplicate",
      company: "Acme",
      url: "https://boards.greenhouse.io/acme/jobs/123",
    },
    // Without a slug: skipped.
    { title: "No slug" },
  ],
  meta: { total: 45, limit: 20, offset: 0 },
};

/** FreeHire's last page: fewer than a full page of results. */
export const freehireLastPage = {
  data: [
    {
      public_slug: "design-systems-canal",
      source: "ashby",
      title: "Design Systems Designer",
      company: "Canal Software",
      location: "Amsterdam",
      url: "https://jobs.ashbyhq.com/canal/abc",
      work_mode: "hybrid",
      posted_at: "2026-09-01T12:00:00Z",
      description: "Canal Software needs a design-systems designer.",
      enrichment: { salary_min: 52000, salary_max: 52000, salary_currency: "EUR", salary_period: "year" },
    },
  ],
  meta: { total: 21, limit: 20, offset: 20 },
};

/** An InfoJobs offer list (api/9/offer), shaped as its documentation shows it; made-up companies. */
export const infojobsPage = {
  currentPage: 1,
  pageSize: 50,
  totalResults: 120,
  currentResults: 3,
  totalPages: 3,
  availableSortingMethods: ["updated-desc", "relevancia-desc"],
  sortBy: "updated-desc",
  sinceDate: "_7_DAYS",
  offers: [
    {
      id: "a1b2c3d4e5f6",
      title: "Desarrollador/a  Frontend  React",
      province: { id: 46, value: "Valencia/València" },
      city: "Paterna",
      link: "https://www.infojobs.net/paterna/desarrollador-frontend-react/of-ia1b2c3d4e5f6",
      category: { id: 150, value: "Informática y telecomunicaciones" },
      contractType: { id: 1, value: "Indefinido" },
      salaryMin: { id: 0, value: "30.000 €" },
      salaryMax: { id: 0, value: "38.000 €" },
      salaryPeriod: { id: 3, value: "Bruto/año" },
      salaryDescription: "30.000€ - 38.000€ Bruto/año",
      experienceMin: { id: 6, value: "Al menos 2 años" },
      workDay: { id: 1, value: "Jornada completa" },
      teleworking: { id: 3, value: "Híbrido" },
      requirementMin: "Al menos 2 años de experiencia con React y TypeScript.",
      author: { id: "1234567890", name: "Huerta Digital, S.L.", uri: "https://www.infojobs.net/huerta-digital", logoUrl: "" },
      published: "2026-12-08T09:30:00.000Z",
      updated: "2026-12-09T07:00:00.000Z",
      bold: false,
      applications: "12",
    },
    {
      id: "b2c3d4e5f6a1",
      title: "Programador Java (100% remoto)",
      province: { id: 28, value: "Madrid" },
      city: "Madrid",
      link: "https://www.infojobs.net/madrid/programador-java/of-ib2c3d4e5f6a1",
      salaryDescription: "",
      teleworking: { id: 2, value: "Solo teletrabajo" },
      requirementMin: "",
      author: { id: "222", name: "Naranjo Software SA" },
      published: "2026-12-07T11:00:00.000Z",
      updated: "2026-12-07T11:00:00.000Z",
    },
    {
      id: "c3d4e5f6a1b2",
      title: "Técnico de soporte",
      province: { id: 46, value: "Valencia/València" },
      city: "Valencia",
      link: "javascript:alert(1)",
      teleworking: { id: 1, value: "Presencial" },
      author: { id: "333", name: "Albufera Servicios" },
      published: "not a date",
    },
  ],
};

/** One InfoJobs offer (api/7/offer/{id}), its whole text. */
export const infojobsOffer = {
  id: "a1b2c3d4e5f6",
  title: "Desarrollador/a Frontend React",
  description: "<p>Buscamos una persona para nuestro equipo de producto.</p><p>Trabajarás con diseño.</p>",
  minRequirements: "Al menos 2 años con React.",
  desiredRequirements: "Experiencia con Next.js.",
  link: "https://www.infojobs.net/paterna/desarrollador-frontend-react/of-ia1b2c3d4e5f6",
  profile: { name: "Huerta Digital, S.L." },
};

/** A company's Greenhouse board (boards-api.greenhouse.io/v1/boards/{board}/jobs?content=true); made up. */
export const greenhouseBoard = {
  jobs: [
    {
      id: 4012345,
      title: "Senior Product Designer",
      company_name: "Huerta Digital",
      location: { name: "Valencia, Spain" },
      absolute_url: "https://job-boards.greenhouse.io/huertadigital/jobs/4012345",
      first_published: "2026-12-08T10:00:00-05:00",
      content: "&lt;p&gt;Design our apps.&lt;/p&gt;",
    },
    {
      id: 4012346,
      title: "Product Designer",
      company_name: "Huerta Digital",
      location: { name: "Remote - Spain" },
      absolute_url: "https://job-boards.greenhouse.io/huertadigital/jobs/4012346",
      first_published: "2026-12-07T10:00:00-05:00",
      content: "&lt;p&gt;Design from anywhere in Spain.&lt;/p&gt;",
    },
    {
      id: 4012347,
      title: "Product Designer",
      company_name: "Huerta Digital",
      location: { name: "New York, NY" },
      absolute_url: "https://job-boards.greenhouse.io/huertadigital/jobs/4012347",
      first_published: "2026-12-07T10:00:00-05:00",
      content: "&lt;p&gt;Design in New York.&lt;/p&gt;",
    },
  ],
  meta: { total: 3 },
};

/** A company's Lever postings (api.lever.co/v0/postings/{company}?mode=json); made up. */
export const leverBoard = [
  {
    id: "5f1e2d3c-0000-4000-8000-000000000001",
    text: "Product Designer",
    categories: { location: "Valencia", allLocations: ["Valencia", "Madrid"], team: "Design" },
    workplaceType: "hybrid",
    createdAt: 1765180800000,
    hostedUrl: "https://jobs.lever.co/naranjo/5f1e2d3c-0000-4000-8000-000000000001",
    descriptionPlain: "Design for our customers.",
    lists: [{ text: "What you'll do", content: "<li>Research</li><li>Prototype</li>" }],
    additionalPlain: "Hybrid in Valencia.",
  },
];

/** A company's Ashby board (api.ashbyhq.com/posting-api/job-board/{name}); made up. */
export const ashbyBoard = {
  apiVersion: "1",
  jobs: [
    {
      id: "8a7b6c5d-0000-4000-8000-000000000002",
      title: "Product  Designer",
      location: "Remote",
      secondaryLocations: [{ location: "Spain" }],
      isRemote: true,
      publishedAt: "2026-12-08T08:00:00.000+00:00",
      jobUrl: "https://jobs.ashbyhq.com/albufera/8a7b6c5d-0000-4000-8000-000000000002",
      descriptionPlain: "Design across Europe.",
      compensation: { scrapeableCompensationSalarySummary: "€45K – €55K" },
    },
  ],
};

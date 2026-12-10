// Answers from the portals this fork adds (docs/portales-es.md), in each
// one's own shape, as they answered in December 2026, with made-up
// companies, jobs and people.

export const joobleAnswer = {
  totalCount: 41,
  jobs: [
    {
      id: -771234567890123,
      title: "Desarrollador/a <b>Frontend</b> React",
      location: "València, Comunidad Valenciana",
      snippet: "Buscamos desarrollador/a <b>frontend</b> con experiencia en React y TypeScript...",
      salary: "30.000 € - 38.000 € al año",
      source: "infojobs.net",
      type: "Jornada completa",
      link: "https://es.jooble.org/desc/-771234567890123?ckey=frontend",
      company: "Huerta Digital",
      updated: "2026-12-09T10:15:00.0000000",
    },
    { title: "Sin identificador", link: "" },
  ],
};

export const careerjetAnswer = {
  type: "JOBS",
  hits: 120,
  pages: 3,
  jobs: [
    {
      title: "Programador/a Java",
      company: "Naranjo Software",
      date: "Tue, 08 Dec 2026 09:00:00 GMT",
      description: "Proyecto estable en <b>Paterna</b> con Java y Spring...",
      locations: "Paterna, Valencia",
      salary: "28.000 € - 34.000 € al año",
      salary_min: 28000,
      salary_max: 34000,
      salary_currency_code: "EUR",
      salary_type: "Y",
      site: "www.tecnoempleo.com",
      url: "https://jobviewtrack.com/es-es/job-1a2b3c4d5e/abcdef0123456789",
    },
  ],
};

/** Careerjet's answer when the place is ambiguous: places to choose from, no jobs. */
export const careerjetLocations = { type: "LOCATIONS", locations: ["Valencia, Venezuela", "Valencia, España"] };

export const ticjobFeed = `<?xml version="1.0" encoding="utf-8"?><rss version="2.0"><channel><title>ticjob.es: desarrollador</title><link>https://ticjob.es/</link>
<item><title>Desarrollador/a Backend Python (Híbrido) - Albufera Tech - Valencia,Valencia,46001,ES</title><link>https://ticjob.es/esp/trabajo/desarrollador-backend-python/70001</link><pubDate>Wed, 09 Dec 2026 08:00:00 GMT</pubDate><description>Buscamos una persona con experiencia en Python y Django...</description><guid>https://ticjob.es/esp/trabajo/desarrollador-backend-python/70001</guid></item>
<item><title>Desarrollador/a Java (Remoto) - Naranjo Software - Madrid,Madrid,28001,ES</title><link>https://ticjob.es/esp/trabajo/desarrollador-java/70002</link><pubDate>Tue, 08 Dec 2026 08:00:00 GMT</pubDate><description>Java 17 y Spring Boot...</description><guid>https://ticjob.es/esp/trabajo/desarrollador-java/70002</guid></item>
<item><title>Analista de datos - Huerta Digital - Madrid,Madrid,28001,ES</title><link>https://ticjob.es/esp/trabajo/analista-de-datos/70003</link><pubDate>Tue, 08 Dec 2026 08:00:00 GMT</pubDate><description>SQL y Power BI.</description><guid>https://ticjob.es/esp/trabajo/analista-de-datos/70003</guid></item>
</channel></rss>`;

/** The BOE's section II.B feed, as it sends it: ISO-8859-1. */
export const boeFeed = `<?xml version="1.0" encoding="ISO-8859-1"?>
<rss version="2.0"><channel><title>BOE - Boletín Oficial del Estado</title>
<item><title>Sumario</title><link>https://www.boe.es/boe/dias/2026/12/10/</link><description>Sumario del diario núm. 306</description><category>Sumario</category><guid isPermaLink="true">https://www.boe.es/boe/dias/2026/12/10/</guid><pubDate>Thu, 10 Dec 2026 00:00:00 +0100</pubDate></item>
<item><title>Resolución de 1 de diciembre de 2026, del Ayuntamiento de Alboraia (Valencia/València), referente a la convocatoria para proveer una plaza de Técnico de Informática.</title><link>https://www.boe.es/diario_boe/txt.php?id=BOE-A-2026-90001</link><description>II. Autoridades y personal. - B. Oposiciones y concursos - ADMINISTRACIÓN LOCAL - Personal funcionario y laboral - Referencia: BOE-A-2026-90001</description><category>II. Autoridades y personal. - B. Oposiciones y concursos</category><category>ADMINISTRACIÓN LOCAL</category><guid isPermaLink="true">https://www.boe.es/boe/dias/2026/12/10/pdfs/BOE-A-2026-90001.pdf</guid><pubDate>Thu, 10 Dec 2026 00:00:00 +0100</pubDate></item>
<item><title>Resolución de 2 de diciembre de 2026, de la Subsecretaría, por la que se convoca proceso selectivo para ingreso en el Cuerpo de Técnicos Auxiliares de Informática.</title><link>https://www.boe.es/diario_boe/txt.php?id=BOE-A-2026-90002</link><description>II. Autoridades y personal. - B. Oposiciones y concursos - MINISTERIO PARA LA TRANSFORMACIÓN DIGITAL - Referencia: BOE-A-2026-90002</description><category>II. Autoridades y personal. - B. Oposiciones y concursos</category><category>MINISTERIO PARA LA TRANSFORMACIÓN DIGITAL</category><guid isPermaLink="true">https://www.boe.es/boe/dias/2026/12/10/pdfs/BOE-A-2026-90002.pdf</guid><pubDate>Thu, 10 Dec 2026 00:00:00 +0100</pubDate></item>
</channel></rss>`;

export const fourDayWeekAnswer = {
  data: [
    {
      id: "01a2569e-0000-7f66-a95d-000000000001",
      slug: "backend-engineer-at-albufera-0001",
      title: "Backend Engineer",
      description: "**Albufera** builds tools for farmers.\n\n- Go\n- PostgreSQL",
      url: "https://4dayweek.io/job/backend-engineer-at-albufera-0001",
      work_arrangement: "remote",
      locations: [{ city: null, country: "Spain", is_primary: true }],
      posted_at: "2026-12-08T17:05:55Z",
      company: { name: "Albufera", country: "Spain" },
    },
  ],
  page: 1,
  limit: 50,
  total: 1,
  has_more: false,
};

export const remotiveFeed = `<rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/"><channel><title>Remotive Remote Jobs RSS Feed</title>
<item><title>Senior Frontend Developer</title><jobId>3000001</jobId><company>Huerta Digital</company><location>Europe</location><guid isPermaLink="false">https://remotive.com/remote-jobs/software-development/senior-frontend-developer-3000001</guid><link>https://remotive.com/remote-jobs/software-development/senior-frontend-developer-3000001</link><pubDate>Tue, 08 Dec 2026 21:48:02 GMT</pubDate><dc:creator>Huerta Digital</dc:creator><description><![CDATA[<p>Build our <b>React</b> app.</p>]]></description></item>
<item><title>Sales Manager</title><jobId>3000002</jobId><company>Naranjo</company><location>USA Only</location><link>https://remotive.com/remote-jobs/sales/sales-manager-3000002</link><pubDate>Tue, 08 Dec 2026 21:48:02 GMT</pubDate><description>Sell.</description></item>
</channel></rss>`;

export const weWorkRemotelyFeed = `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>We Work Remotely</title>
<item><title>Albufera: Senior Frontend Developer</title><region>Anywhere in the World</region><category>Front-End Programming</category><description>&lt;p&gt;React and TypeScript.&lt;/p&gt;</description><pubDate>Wed, 09 Dec 2026 10:00:00 +0000</pubDate><guid>https://weworkremotely.com/remote-jobs/albufera-senior-frontend-developer</guid><link>https://weworkremotely.com/remote-jobs/albufera-senior-frontend-developer?utm_source=rss</link></item>
</channel></rss>`;

export const workingNomadsAnswer = [
  {
    url: "https://www.workingnomads.com/job/go/4000001/",
    title: "Senior Frontend Developer",
    description: "<p>React, remote in Europe.</p>",
    company_name: "Naranjo",
    category_name: "Development",
    tags: "react,typescript",
    location: "Europe",
    pub_date: "2026-12-10T08:12:10-05:00",
  },
];

export const remoteFirstJobsFeed = `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>Remote Software Development Jobs RSS</title>
<item><title>Senior Frontend Developer · Spain, Portugal at Huerta Digital</title><link>https://remotefirstjobs.com/companies/huerta-digital/jobs/senior-frontend-developer-5000001</link><description>&lt;p&gt;React.&lt;/p&gt;</description><pubDate>Wed, 09 Dec 2026 10:00:00 +0000</pubDate><guid>https://remotefirstjobs.com/companies/huerta-digital/jobs/senior-frontend-developer-5000001</guid></item>
</channel></rss>`;

export const jobspressoFeed = `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel><title>Jobspresso</title>
<item><title>Senior Frontend Developer &#8211; Design Systems</title><link>https://jobspresso.co/job/senior-frontend-developer-design-systems-albufera/</link><dc:creator><![CDATA[Albufera<br>⚲&nbsp;Europe]]></dc:creator><pubDate>Thu, 10 Dec 2026 14:27:44 +0000</pubDate><guid isPermaLink="false">https://jobspresso.co/job/senior-frontend-developer-design-systems-albufera/</guid><description><![CDATA[Short text.]]></description><content:encoded><![CDATA[<p>Whole text about the design system.</p>]]></content:encoded></item>
</channel></rss>`;

export const workableAccount = {
  name: "Albufera",
  description: "",
  jobs: [
    {
      title: "Product Designer",
      shortcode: "A1B2C3D4E5",
      employment_type: "Full-time",
      telecommuting: false,
      department: "Design",
      url: "https://apply.workable.com/j/A1B2C3D4E5",
      application_url: "https://apply.workable.com/j/A1B2C3D4E5/apply",
      published_on: "2026-12-07",
      created_at: "2026-12-06",
      country: "Spain",
      city: "Valencia",
      state: "Valencian Community",
      description: "<p>Design our <strong>apps</strong>.</p>",
    },
  ],
};

export const personioFeed = `<?xml version="1.0" encoding="UTF-8"?>
<workzag-jobs>
<position>
    <id>2900001</id>
    <subcompany>Naranjo Software S.L.</subcompany>
    <office>Valencia</office>
    <additionalOffices><office>Madrid</office></additionalOffices>
    <department>Product</department>
    <name>Product Designer (m/f/d)</name>
    <jobDescriptions>
        <jobDescription><name>Your role</name><value><![CDATA[<p>Design our apps.</p>]]></value></jobDescription>
    </jobDescriptions>
    <employmentType>permanent</employmentType>
    <createdAt>2026-12-03T10:48:56+00:00</createdAt>
    <applyUrl>https://naranjo.jobs.personio.de/job/2900001</applyUrl>
</position>
</workzag-jobs>`;

export const teamtailorFeed = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:tt="https://teamtailor.com/locations"><channel><title>Albufera</title>
<item><title>Product Designer</title><description>&lt;p&gt;Design our apps.&lt;/p&gt;</description><pubDate>Mon, 07 Dec 2026 11:31:06 +0100</pubDate><link>https://albufera.teamtailor.com/jobs/6000001-product-designer</link><guid>8d5b2a3c-0000-4000-8000-000000000001</guid><remoteStatus>hybrid</remoteStatus>
<tt:locations><tt:location><tt:name>Valencia</tt:name><tt:city>Valencia</tt:city><tt:country>Spain</tt:country></tt:location></tt:locations></item>
</channel></rss>`;

export const gemPosts = [
  {
    id: "am9icG9zdDoxAAAAAAAAAAAAAA",
    title: "Product Designer",
    absolute_url: "https://jobs.gem.com/huerta/am9icG9zdDoxAAAAAAAAAAAAAA",
    first_published_at: "2026-12-05T00:36:12.573Z",
    created_at: "2026-12-04T22:19:39.236Z",
    location: { name: "Valencia, Spain" },
    location_type: "hybrid",
    offices: [{ location: { name: "Valencia, Spain" } }],
    content: "<h2>Role</h2><p>Design our apps.</p>",
    content_plain: "Role\nDesign our apps.",
  },
];

export const pinpointPostings = {
  data: [
    {
      id: "610001",
      title: "Product Designer",
      url: "https://naranjo.pinpointhq.com/en/postings/6fc547ee-0000-4000-8000-000000000001",
      description: "<div>Design our apps.</div>",
      key_responsibilities: "<ul><li>Own the design system</li></ul>",
      skills_knowledge_expertise: null,
      benefits: null,
      workplace_type: "remote",
      compensation_minimum: 40000,
      compensation_maximum: 50000,
      compensation_currency: "EUR",
      compensation_frequency: "year",
      location: { city: "Valencia", province: "Valencia", name: "Valencia" },
    },
  ],
};

export const manatalJobs = {
  count: 1,
  next: null,
  previous: null,
  results: [
    {
      id: 2883001,
      hash: "L9Y69V66",
      organization_name: "Design",
      position_name: "Product Designer",
      description: "<p>Design our apps.</p>",
      country: "Spain",
      state: "Valencia",
      city: "Valencia",
      location_display: "Valencia, Valencia, Spain",
      is_remote: null,
    },
  ],
};

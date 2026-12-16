import type { PortalView } from "@/lib/job-search/sources";

import { WIKI, type Instruction } from "./instructions";

// The setup guide's job search step (E21-3, E22-9): where the user looks
// and for what kind of work, then the portals that cover it, several at
// once. Until the market's catalog (E23-4) these are the built-ins.

export type JobKind = "tech" | "any" | "none";

export const JOB_KINDS: readonly { value: JobKind; name: string; description: string }[] = [
  { value: "tech", name: "Mostly tech", description: "Software, design, data and other roles at tech companies." },
  { value: "any", name: "Any kind of job", description: "Every field, from the big job sites. Most need a free key, which takes a few minutes to get." },
  { value: "none", name: "None for now", description: "You'll paste the postings you find yourself. Positions stays off until you switch on a portal in Settings." },
];

/** "Remote, anywhere": only the portals that list jobs in every country. */
export const ANYWHERE = "anywhere";

/** How to set up a built-in portal, in the guide. */
export type PortalGuide = { about: string; cost: string; steps: readonly Instruction[] };

export const PORTAL_GUIDES: Readonly<Record<string, PortalGuide>> = {
  FREEHIRE: {
    about: "Postings read straight from companies' own career pages, mostly tech, in most countries, with their whole text.",
    cost: "Free for personal use, with no key.",
    steps: [],
  },
  ADZUNA: {
    about: "Adzuna's own job index in 19 countries. It shares the start of each posting, and Dossier reads the rest from the posting's page.",
    cost: "A free key, with no card. Your account shows how many searches it allows.",
    steps: [
      {
        text: "Sign up as an Adzuna developer. The form asks for an organisation and a website: pick **Personal job search** as what you'll use it for, and enter a page of your own, such as your LinkedIn profile.",
        link: { href: "https://developer.adzuna.com/signup", label: "Adzuna's sign-up" },
      },
      { text: "Your account shows an application ID and a key. Copy both below." },
    ],
  },
  JSEARCH: {
    about: "Postings from LinkedIn, Indeed, Glassdoor and company sites, through Google for Jobs, in most countries.",
    cost: "A free plan with a small number of searches each month, and no card. Its page shows how many.",
    steps: [
      { text: "Sign up on OpenWeb Ninja's developer portal and choose JSearch's free plan.", link: { href: "https://app.openwebninja.com", label: "OpenWeb Ninja" } },
      { text: "Copy your API key and paste it below." },
    ],
  },
  ARBEITSAGENTUR: {
    about: "Germany's Federal Employment Agency: every kind of job in Germany, from its own job board.",
    cost: "Free, with no key. It has no official API, so it's your choice, after its note.",
    steps: [],
  },
  INFOJOBS: {
    about: "Spain's biggest job board, through its official API: every kind of job in Spain, newest first.",
    cost: "Free API keys for an application you register with InfoJobs Developer.",
    steps: [
      {
        text: "Sign in to InfoJobs Developer with an InfoJobs account and register a new application. Read its terms of use there before you do.",
        link: { href: "https://developer.infojobs.net/", label: "InfoJobs Developer" },
      },
      { text: "Your application shows a client ID and a client secret. Copy both below." },
    ],
  },
  GREENHOUSE: {
    about: "The job boards of companies you choose that hire with Greenhouse, read straight from each board, with whole postings.",
    cost: "Free, with no key. List each company's board name, as in boards.greenhouse.io/acme.",
    steps: [],
  },
  LEVER: {
    about: "The job boards of companies you choose that hire with Lever, read straight from each board, with whole postings.",
    cost: "Free, with no key. List each company's board name, as in jobs.lever.co/acme.",
    steps: [],
  },
  ASHBY: {
    about: "The job boards of companies you choose that hire with Ashby, read straight from each board, with whole postings.",
    cost: "Free, with no key. List each company's board name, as in jobs.ashbyhq.com/acme.",
    steps: [],
  },
  // The rest are this fork's (docs/portales-es.md).
  LEVER_EU: {
    about: "The job boards of companies you choose that hire with Lever on its EU servers, read straight from each board, with whole postings.",
    cost: "Free, with no key. List each company's board name, as in jobs.eu.lever.co/acme.",
    steps: [],
  },
  EMAIL_ALERTS: {
    about:
      "The jobs in the alert emails that LinkedIn, Indeed, InfoJobs, Tecnoempleo, Infoempleo, Glassdoor and other portals send you. Those portals don't allow programs on their sites, so Dossier reads their alerts from your own Gmail instead, and links each job to its page.",
    cost: "Free. Needs Google connected with reading mail, and alerts set up on each portal.",
    steps: [
      { text: "Connect Google in **Settings → Google** and switch on reading mail. Dossier only reads the alert emails of these portals, and keeps the jobs, not the mail." },
      {
        text: "On each portal you use, save a search and turn on its email alerts (daily is best): LinkedIn, Indeed, InfoJobs, Tecnoempleo, Infoempleo, Glassdoor, Talent.com, Jooble, Trabajos.com, Turijobs, Ticjob, Manfred, Domestika, Wellfound or Welcome to the Jungle. Use the Gmail address you connected.",
      },
      { text: "Searches then match the jobs in the alerts of the last two weeks, or of the time the search asks for." },
    ],
  },
  JOOBLE: {
    about: "Jooble's index of jobs in Spain, gathered from many Spanish job sites, through its official API. It shares the start of each posting.",
    cost: "A free key from Jooble, for 100 searches a day.",
    steps: [
      { text: "Ask for an API key on Jooble's API page. It asks for your name, email and a website: a page of your own, such as your LinkedIn profile, will do.", link: { href: "https://jooble.org/api/about", label: "Jooble's API page" } },
      { text: "Jooble emails you the key. Paste it below." },
    ],
  },
  CAREERJET: {
    about: "Careerjet's index of jobs in Spain, the one Opcionempleo shows, through its official API for publishers.",
    cost: "A free publisher key from Careerjet, for a site of yours, from a fixed public IP address.",
    steps: [
      { text: "Sign up as a Careerjet publisher and ask for an API key. It's meant for sites that show its jobs: say what you'll use it for.", link: { href: "https://www.careerjet.com/partners/api", label: "Careerjet's API" } },
      { text: "Give Careerjet this server's public IP address; it only answers from addresses it knows. Paste the key and the address below." },
    ],
  },
  TICJOB: {
    about: "Spanish IT jobs from Ticjob, through the RSS feed its own search page offers for each search.",
    cost: "Free, with no key, for your own use.",
    steps: [],
  },
  BOE: {
    about: "Public-sector jobs in Spain: the calls in today's Boletín Oficial del Estado (oposiciones y concursos), from its open RSS feed. Local councils publish theirs there too, with the province in the title.",
    cost: "Free, with no key. Credit the BOE as the source, as Dossier does.",
    steps: [],
  },
  FOURDAYWEEK: {
    about: "Jobs with a four-day or shorter week, remote, hybrid and on-site, from 4dayweek.io's public API.",
    cost: "Free, with no key.",
    steps: [],
  },
  HIMALAYAS: {
    about: "Remote jobs from Himalayas, searched by keyword and by the country they can be done from.",
    cost: "Free, with no key.",
    steps: [],
  },
  REMOTIVE: {
    about: "Remote jobs from Remotive's public RSS feed, matched to your search.",
    cost: "Free, with no key.",
    steps: [],
  },
  REMOTEOK: {
    about: "Remote jobs, mostly in tech, from Remote OK's public feed, matched to your search.",
    cost: "Free, with no key.",
    steps: [],
  },
  WEWORKREMOTELY: {
    about: "Remote jobs, mostly in tech, from We Work Remotely's public RSS feed, matched to your search.",
    cost: "Free, with no key.",
    steps: [],
  },
  WORKINGNOMADS: {
    about: "Remote jobs from Working Nomads' public jobs API, matched to your search.",
    cost: "Free, with no key.",
    steps: [],
  },
  REMOTEFIRSTJOBS: {
    about: "Remote jobs from Remote First Jobs' public RSS feeds, one for the field you choose.",
    cost: "Free, with no key.",
    steps: [],
  },
  JOBICY: {
    about: "Remote jobs from Jobicy's public API: the newest hundred, matched to your search.",
    cost: "Free, with no key.",
    steps: [],
  },
  JOBSPRESSO: {
    about: "Hand-picked remote jobs from Jobspresso's public RSS feed, matched to your search.",
    cost: "Free, with no key, for your own use.",
    steps: [],
  },
  WORKABLE: {
    about: "The job boards of companies you choose that hire with Workable, read straight from each board, with whole postings.",
    cost: "Free, with no key. List each company's name, as in apply.workable.com/acme.",
    steps: [],
  },
  PERSONIO: {
    about: "The job boards of companies you choose that hire with Personio, read from each careers site's feed, with whole postings.",
    cost: "Free, with no key. List each company's name, as in acme.jobs.personio.de.",
    steps: [],
  },
  TEAMTAILOR: {
    about: "The job boards of companies you choose that hire with Teamtailor, read from each careers site's feed, with whole postings.",
    cost: "Free, with no key. List each company's name, as in acme.teamtailor.com.",
    steps: [],
  },
  GEM: {
    about: "The job boards of companies you choose that hire with Gem, read straight from each board, with whole postings.",
    cost: "Free, with no key. List each company's board name, as in jobs.gem.com/acme.",
    steps: [],
  },
  PINPOINT: {
    about: "The job boards of companies you choose that hire with Pinpoint, read straight from each board, with whole postings.",
    cost: "Free, with no key. List each company's name, as in acme.pinpointhq.com.",
    steps: [],
  },
  MANATAL: {
    about: "The job boards of companies you choose that hire with Manatal, read straight from each careers page, with whole postings.",
    cost: "Free, with no key. List each company's name, as in careers-page.com/acme.",
    steps: [],
  },
};

/** How to set up a portal: a built-in's own guide, or what an added portal says about itself (E23-3). */
export const guideFor = (portal: Pick<PortalView, "id" | "description" | "tag">): PortalGuide => PORTAL_GUIDES[portal.id] ?? { about: portal.description, cost: portal.tag, steps: [] };

/** Whether a portal needs a key of the user's own. */
export const needsKey = (portal: Pick<PortalView, "fields">) => portal.fields.some((field) => field.type === "secret");

/** The portals that list jobs where the user looks: in their country, or in every country for remote anywhere. */
export function portalsFor<T extends { countries: readonly string[] | null }>(portals: readonly T[], where: string): T[] {
  return portals.filter((portal) => portal.countries === null || (where !== ANYWHERE && portal.countries.includes(where)));
}

/**
 * Whether a portal starts ticked: free, with no note to accept, for the kind
 * of work asked, and searchable as it is (companies' boards need a list
 * first, and the job alert emails Google connected).
 */
export function startsTicked(portal: Pick<PortalView, "fields" | "consent" | "kinds"> & { id?: string }, kind: JobKind): boolean {
  if (portal.id === "EMAIL_ALERTS") return false;
  return !needsKey(portal) && portal.consent === null && portal.kinds.includes(kind) && !portal.fields.some((field) => field.type === "list");
}

export const JOB_SOURCES_HELP = `${WIKI}/Choosing-a-job-source`;

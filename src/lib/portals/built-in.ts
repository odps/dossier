import { portalConfigSchema, type PortalConfig } from "./format";
import adzuna from "./built-in/adzuna.json";
import arbeitsagentur from "./built-in/arbeitsagentur.json";
import ashby from "./built-in/ashby.json";
import boe from "./built-in/boe.json";
import careerjet from "./built-in/careerjet.json";
import emailAlerts from "./built-in/email-alerts.json";
import fourdayweek from "./built-in/fourdayweek.json";
import freehire from "./built-in/freehire.json";
import gem from "./built-in/gem.json";
import greenhouse from "./built-in/greenhouse.json";
import himalayas from "./built-in/himalayas.json";
import infojobs from "./built-in/infojobs.json";
import jobicy from "./built-in/jobicy.json";
import jobspresso from "./built-in/jobspresso.json";
import jooble from "./built-in/jooble.json";
import jsearch from "./built-in/jsearch.json";
import lever from "./built-in/lever.json";
import leverEu from "./built-in/lever-eu.json";
import manatal from "./built-in/manatal.json";
import personio from "./built-in/personio.json";
import pinpoint from "./built-in/pinpoint.json";
import remotefirstjobs from "./built-in/remotefirstjobs.json";
import remoteok from "./built-in/remoteok.json";
import remotive from "./built-in/remotive.json";
import teamtailor from "./built-in/teamtailor.json";
import ticjob from "./built-in/ticjob.json";
import weworkremotely from "./built-in/weworkremotely.json";
import workable from "./built-in/workable.json";
import workingnomads from "./built-in/workingnomads.json";

// The portals that come with Dossier (E22-2, #388): JSearch, Adzuna, FreeHire
// and the Bundesagentur für Arbeit, as configs in the same format as any
// other portal, in the order Settings lists them. This is the snapshot a
// release bundles (`yarn portals-snapshot`); the public dossier-portals
// repository is their one source (E23-1, S4a), and newer versions reach
// installs through the catalog between releases. Their environment variables
// are mapped in code, in src/lib/job-search/config.ts, never in the configs.
//
// This fork bundles more (audit §3, and docs/portales-es.md): InfoJobs,
// through its official API with the user's own keys, which is this fork's
// own config (it uses `basicAuth`, which the catalog's format doesn't have),
// and the catalog's Greenhouse, Lever and Ashby, the companies' own boards,
// as they are there. Then every other source whose API, feed or terms allow
// it (December 2026): Jooble and Careerjet with the user's keys; Ticjob and
// the BOE for Spain; the catalog's Himalayas, Jobicy and Remote OK, and
// Remotive through its RSS feed, since its robots.txt keeps robots off its
// API; 4 Day Week, We Work Remotely, Working Nomads, Remote First Jobs and
// Jobspresso; and the companies' boards on Workable, Personio, Teamtailor,
// Gem, Pinpoint and Manatal, and on Lever's EU servers, which answer at an
// address of their own. The job alert emails are read from Gmail by
// code of their own (src/lib/job-alerts): their config only describes them.

export const BUILT_IN_PORTALS: readonly PortalConfig[] = [
  jsearch,
  adzuna,
  infojobs,
  emailAlerts,
  jooble,
  careerjet,
  ticjob,
  boe,
  freehire,
  arbeitsagentur,
  fourdayweek,
  himalayas,
  remotive,
  remoteok,
  weworkremotely,
  workingnomads,
  remotefirstjobs,
  jobicy,
  jobspresso,
  greenhouse,
  lever,
  leverEu,
  ashby,
  workable,
  personio,
  teamtailor,
  gem,
  pinpoint,
  manatal,
].map((config) => portalConfigSchema.parse(config));

const BY_ID = new Map(BUILT_IN_PORTALS.map((config) => [config.id, config]));

/** A built-in portal's config, or undefined for any other id. */
export function builtInPortal(id: string): PortalConfig | undefined {
  return BY_ID.get(id);
}

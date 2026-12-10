import type { SearchQuery } from "./search";

// The same search on the portals Dossier can't read for the user (Xperia
// fork, docs/portales-es.md): LinkedIn, Indeed, Tecnoempleo, Infoempleo and
// the rest forbid programs on their sites, so Find jobs links to their own
// search pages, filled in from the search, for the user to open in their
// browser. Nothing here fetches anything. Client-safe.

export type OpenSearchLink = { name: string; url: string };

type Query = Pick<SearchQuery, "keywords" | "place" | "country" | "remoteOnly" | "postedWithin">;

const q = encodeURIComponent;
/** LinkedIn's "posted within" filter: seconds. */
const LINKEDIN_POSTED: Record<string, string> = { day: "r86400", "3days": "r259200", week: "r604800", month: "r2592000" };
/** Indeed's: days. */
const INDEED_POSTED: Record<string, string> = { day: "1", "3days": "3", week: "7", month: "14" };
const EU = new Set("at be bg cy cz de dk ee es fi fr gr hr hu ie is it li lt lu lv mt nl no pl pt ro se si sk ch".split(" "));

function link(name: string, url: string): OpenSearchLink {
  return { name, url };
}

/**
 * Links to the same search on other portals' own sites, Spain's first for a
 * search in Spain; none without words to search for.
 */
export function openSearchLinks(query: Query): OpenSearchLink[] {
  const words = query.keywords.trim();
  if (!words) return [];
  const place = query.remoteOnly ? "" : query.place.trim();
  const spain = query.country === "es";
  const remoteWords = spain ? `${words} teletrabajo` : `${words} remote`;
  const what = query.remoteOnly ? remoteWords : words;
  const where = place || (spain ? "España" : "");

  const linkedin = new URLSearchParams({ keywords: words });
  if (place || spain) linkedin.set("location", place || "España");
  if (query.remoteOnly) linkedin.set("f_WT", "2");
  if (LINKEDIN_POSTED[query.postedWithin]) linkedin.set("f_TPR", LINKEDIN_POSTED[query.postedWithin]);

  const indeed = new URLSearchParams({ q: what });
  if (place) indeed.set("l", place);
  if (INDEED_POSTED[query.postedWithin]) indeed.set("fromage", INDEED_POSTED[query.postedWithin]);
  const indeedHost = spain ? "es.indeed.com" : "www.indeed.com";

  const general = [
    link("LinkedIn", `https://www.linkedin.com/jobs/search/?${linkedin}`),
    link("Indeed", `https://${indeedHost}/jobs?${indeed}`),
    link("Glassdoor", `https://www.glassdoor.${spain ? "es/Empleo" : "com/Job"}/jobs.htm?sc.keyword=${q(what)}`),
  ];
  const spanish = spain
    ? [
        link("InfoJobs", `https://www.infojobs.net/jobsearch/search-results/list.xhtml?keyword=${q(what)}`),
        link("Tecnoempleo", `https://www.tecnoempleo.com/ofertas-trabajo/?te=${q(what)}`),
        link("Infoempleo", `https://www.infoempleo.com/trabajo/?search=${q(what)}${place ? `&region=${q(place)}` : ""}`),
        link("Jooble", `https://es.jooble.org/SearchResult?ukw=${q(what)}${place ? `&rgns=${q(place)}` : ""}`),
        link("Talent.com", `https://es.talent.com/jobs?k=${q(what)}&l=${q(where)}`),
        link("Opcionempleo", `https://www.opcionempleo.com/buscar/empleos?s=${q(what)}&l=${q(where)}`),
        link("Trabajos.com", `https://www.trabajos.com/ofertas-empleo/?CADENA=${q(what)}`),
        link("Manfred", "https://www.getmanfred.com/ofertas-empleo?onlyActive=true"),
        link("Welcome to the Jungle", `https://www.welcometothejungle.com/es/jobs?query=${q(words)}${place ? `&aroundQuery=${q(`${place}, España`)}` : ""}`),
        link("LABORA", "https://puntlabora.gva.es/puntlabora/ofertas?lang=es"),
        link("Empleo público", "https://administracion.gob.es/empleopublico/resultadosEmpleo"),
      ]
    : [link("Welcome to the Jungle", `https://www.welcometothejungle.com/en/jobs?query=${q(words)}${place ? `&aroundQuery=${q(place)}` : ""}`)];
  const europe = EU.has(query.country) ? [link("EURES", `https://europa.eu/eures/portal/jv-se/search?page=1&resultsPerPage=10&orderBy=BEST_MATCH&keywordsEverywhere=${q(words)}&locationCodes=${q(query.country)}`)] : [];
  // Google's job listings gather many sites at once.
  const google = link("Google", `https://www.google.com/search?ibp=htl;jobs&q=${q([what, place].filter(Boolean).join(" "))}`);
  return [...general, ...spanish, ...europe, google];
}

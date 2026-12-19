# Portales de empleo para España

Cambio propio del fork («Xperia fork»). Revisión de diciembre de 2026 de las fuentes de ofertas de empleo con valor para alguien que busca trabajo en España, sobre todo en tecnología y en la zona de Valencia, y de cómo puede leerlas Dossier.

## La regla

Dossier solo busca por ti en una fuente si se cumple una de estas condiciones:

- tiene una API oficial;
- publica un feed (RSS, XML o JSON) pensado para que otros lo lean;
- sus condiciones de uso permiten el acceso automático.

Además, su `robots.txt` no puede prohibir la ruta que se lee. Nunca se raspa una web que lo prohíbe y nunca se esquiva una protección antibots (Cloudflare, DataDome, Imperva, CAPTCHAs).

Para las fuentes que no cumplen la regla, Dossier te da la misma cobertura de forma legítima:

- **Alertas por correo.** Te suscribes a las alertas del portal con tu Gmail y Dossier lee esas alertas de tu buzón. La sección [Alertas de empleo por correo](#alertas-de-empleo-por-correo) explica cómo.
- **Enlaces de búsqueda.** En Posiciones, debajo de la búsqueda, aparecen enlaces del tipo «Search it on LinkedIn, Indeed, Tecnoempleo…». Llevan las palabras, el lugar y los filtros de tu búsqueda, y los abres tú en el navegador. Dossier no descarga nada de esas webs.

Cada fuente se muestra con el crédito que piden sus condiciones («Jobs by Jooble», «Fuente de los datos: Agencia Estatal Boletín Oficial del Estado»…). Se muestra en cada oferta, enlazado a su web.

## Resumen

| | Fuentes |
| --- | --- |
| **Ya estaban** | JSearch (LinkedIn, Indeed y Glassdoor a través de Google for Jobs, con clave de RapidAPI u OpenWeb Ninja), Adzuna, InfoJobs (API oficial), FreeHire, Bundesagentur für Arbeit, Greenhouse, Lever, Ashby |
| **Añadidas, sin clave** | BOE (oposiciones y concursos), Ticjob, 4 Day Week, Himalayas, Remotive, Remote OK, We Work Remotely, Working Nomads, Remote First Jobs, Jobicy, Jobspresso, y las bolsas de empresas en Lever (UE), Workable, Personio, Teamtailor, Gem, Pinpoint y Manatal |
| **Añadidas, con clave tuya** | Jooble (clave gratuita), Careerjet / Opcionempleo (clave de publisher) |
| **Añadida, con tu Gmail** | Alertas de empleo por correo: LinkedIn, Indeed, InfoJobs, Tecnoempleo, Infoempleo, Glassdoor, Talent.com, Jooble, Trabajos.com, Turijobs, Ticjob, Manfred, Domestika, Wellfound y Welcome to the Jungle |
| **Solo enlace de búsqueda** | LinkedIn, Indeed, Glassdoor, InfoJobs (web), Tecnoempleo, Infoempleo, Jooble (web), Talent.com, Opcionempleo, Trabajos.com, Manfred, Welcome to the Jungle, LABORA, Empleo público (administracion.gob.es), EURES y Google |
| **Descartadas** | Ver [Descartadas y por qué](#descartadas-y-por-qué) |

## Generalistas

| Fuente | Acceso | Condiciones y robots.txt | En Dossier | Fuentes consultadas |
| --- | --- | --- | --- | --- |
| **InfoJobs** | API oficial REST (`api.infojobs.net`), autenticación básica con client ID y secret | API oficial para apps registradas. El `robots.txt` de la web prohíbe las páginas de búsqueda (`/ofertas_lista.cfm`, `/buscar.empleo/`…), que no se usan | Portal `INFOJOBS` (ya estaba). También alertas y enlace | [developer.infojobs.net](https://developer.infojobs.net/documentation/operation/offer-list-9.xhtml) |
| **Jooble** | API REST oficial: `POST https://jooble.org/api/{clave}` con JSON (`keywords`, `location`, `radius`, `page`) | La API se pide con un formulario. Plan gratuito de 100 peticiones al día. Las condiciones de la web (§4m) prohíben los robots en el sitio, y por eso solo se usa la API. Cloudflare protege la web | **Añadido** `JOOBLE`: solo España, crédito «Jobs by Jooble», enlaza a la oferta en Jooble. También alertas y enlace | [API](https://jooblehelpcenter.freshdesk.com/en/support/solutions/articles/60001448238-rest-api-documentation), [clave](https://jooble.org/api/about), [condiciones](https://jooble.org/info/terms) |
| **Careerjet / Opcionempleo** | API v4 oficial: `GET https://search.api.careerjet.net/v4/query`, con la clave como usuario de autenticación básica, más `user_ip` y `user_agent` obligatorios | Pensada para publishers con web propia y una IP fija declarada. Prohíbe montar una base de datos propia o extraer en bloque. Opcionempleo es la marca de Careerjet en España; su web tiene Cloudflare Turnstile y `robots.txt` prohíbe `/search/`, `/job/`… | **Añadido** `CAREERJET`: úsalo solo si Careerjet te da una clave para este uso. Enlace a Opcionempleo | [API](https://www.careerjet.com/partners/api), [condiciones](https://www.careerjet.com/partners/api/terms-and-conditions) |
| **Adzuna** | API oficial | Ya revisada en el original (#223) | Portal `ADZUNA` (ya estaba) | [developer.adzuna.com](https://developer.adzuna.com/docs/terms_of_service) |
| **JSearch** (LinkedIn, Indeed, Glassdoor vía Google for Jobs) | API de pago por uso (RapidAPI / OpenWeb Ninja) | Ya estaba en el original | Portal `JSEARCH` (ya estaba) | [OpenWeb Ninja](https://www.openwebninja.com/api/jsearch) |
| **Indeed** | Sin API de búsqueda: la Publisher API está retirada y la Job Sync API es solo para publicar | Las condiciones (§D.21) prohíben bots, scrapers y «agentic AI». `robots.txt` prohíbe `/rss`, `/viewjob`, `/rc/`… Cloudflare | **Alertas + enlace** | [legal](https://www.indeed.com/legal), [Job Sync](https://docs.indeed.com/job-sync-api) |
| **LinkedIn** | Sin API pública de búsqueda | `robots.txt`: `User-agent: * Disallow: /`. El acuerdo de usuario (§8.2) prohíbe el scraping | **Alertas + enlace** (y JSearch) | [user agreement](https://www.linkedin.com/legal/user-agreement), `linkedin.com/robots.txt` |
| **Glassdoor** | API cerrada a nuevos usuarios desde 2021 | Las condiciones prohíben agentes automáticos. `robots.txt` prohíbe `/rss/`, `/search/`, `/partners/jobs/`… Cloudflare | **Alertas + enlace** | [condiciones](https://www.glassdoor.com/about/terms-2018-05-22.htm) |
| **Infoempleo** | Sin API | El aviso legal prohíbe acceder a los datos, copiarlos o redistribuirlos. `robots.txt` prohíbe `/rss/`, `/ver_rss/`, `/alertas/`, `/buscar.empleo` | **Alertas + enlace** | [aviso legal](https://www.infoempleo.com/avisolegal/) |
| **Talent.com** | API de publisher; el ID lo da un gestor comercial | `robots.txt` prohíbe la propia ruta de la API (`/services/api-new/search`) y `/api/`. Las condiciones (§C.5) prohíben robots | **Alertas + enlace** | [API](https://www.talent.com/docs/talent-api), [condiciones](https://es.talent.com/terms-of-service) |
| **Trabajos.com** | Sin API | Las condiciones prohíben usar el contenido sin autorización escrita | **Alertas + enlace** | [condiciones](https://www.trabajos.com/condiciones-uso/) |
| **Jobandtalent** | Sin API; es una app | `robots.txt`: `Disallow: /*?*` | Descartada (no tiene alertas por correo con enlaces ni búsqueda web pública) | `jobandtalent.es/robots.txt` |
| **Monster / jobs.es** | — | monster.es redirige a monster.com con DataDome; jobs.es no resuelve; la empresa se declaró insolvente en 2025 | Descartada (no existe) | — |
| **StudentJob** | Sin API | `robots.txt` prohíbe `/api`, `/vacatures*` y las búsquedas | Descartada; usa sus alertas en la web | `studentjob.es/robots.txt` |
| **Primer Empleo** | Sin API ni RSS | Sin condiciones que lo permitan | Descartada | — |
| **Universia / Trabajando.es** | Sin API; Trabajando.es es ya un blog | — | Descartada | — |
| **JobToday** | Sin API | Las condiciones prohíben robots, scraping y enlaces profundos | Descartada | [ToS](https://jobtoday.com/es/legal/tos) |
| **Milanuncios (empleo)** | Sin API | Imperva bloquea. `robots.txt` prohíbe `/api/` y la búsqueda, y bloquea ClaudeBot y GPTBot | Descartada | — |
| **Jobatus, Laboris** | — | No responden (TLS roto o caídos) | Descartadas | — |
| **Jobijoba** | Sin API pública | `robots.txt` prohíbe `/rss`, `/query/` | Descartada | — |
| **Randstad, Adecco, Hays, Michael Page, Page Personnel** | Sin API | Sus `robots.txt` prohíben las rutas de búsqueda (Randstad bloquea ClaudeBot) | Descartadas; usa sus alertas en la web | — |
| **Google (empleos)** | — | No se lee; es un enlace que abres tú | Enlace de búsqueda | — |

## Tecnología

| Fuente | Acceso | Condiciones y robots.txt | En Dossier | Fuentes consultadas |
| --- | --- | --- | --- | --- |
| **Tecnoempleo** | Sin API pública: `api-integraciones.php` es para que las empresas publiquen | `robots.txt` (`User-agent: *`): `Disallow: /alertas-empleo-rss.php`, es decir, el RSS de alertas. Además, `Disallow: /` para ClaudeBot, Claude, anthropic-ai, GPTBot… Su aviso legal (cl. 12) se reserva los derechos de explotación. Cloudflare | **Alertas + enlace** (el enlace solo lleva palabras, sin provincia) | `tecnoempleo.com/robots.txt`, [aviso legal](https://www.tecnoempleo.com/politicaymarco.php) |
| **Ticjob** | El RSS que su propia página de búsqueda ofrece para cada búsqueda: `ticjob.es/esp/rss?keywords=…` | `robots.txt` solo prohíbe páginas legales y del CV. Las condiciones prohíben copiar o distribuir la web; Dossier solo lee el feed para tu uso | **Añadido** `TICJOB`: busca las palabras y filtra el lugar en tu servidor. No descarga las páginas de las ofertas | [condiciones](https://ticjob.es/esp/condiciones), `ticjob.es/robots.txt` |
| **Manfred** | Sin API pública: `api.getmanfred.com` es interna. Solo tiene un sitemap de ofertas | Las condiciones no son accesibles sin JavaScript | **Alertas + enlace** | `getmanfred.com/robots.txt` |
| **Welcome to the Jungle** (con Otta) | Sin API pública. Su ATS («Welcome Kit») tiene un endpoint público de widget, pero necesita la «Org. Ref.» que da cada empresa | Las condiciones (§10) prohíben scripts y robots. `robots.txt`: `Disallow: /*?` | **Alertas + enlace**. Sus alertas enlazan con redirecciones opacas, así que solo se leen los enlaces directos (de una alerta reenviada o pegada) | [condiciones](https://www.welcometothejungle.com/en/pages/terms), [Welcome Kit](https://developers.welcomekit.co/employer-branding-api/get-information-to-build-an-embed.md) |
| **Domestika** | Hay un feed Atom público (`/es/jobs.atom`) | Sus condiciones (§3.3 y §3.4) prohíben cualquier robot y la extracción sistemática | **Alertas** (sin feed) | [condiciones](https://www.domestika.org/es/terms) |
| **Wellfound** (AngelList) | Sin API | Las condiciones (§III) prohíben sistemas automáticos. `robots.txt` prohíbe `/search`, `/_jobs/`. Cloudflare | **Alertas** | [condiciones](https://wellfound.com/terms) |
| **Landing.jobs** | `/api/v1/jobs` responde, pero no está documentada | `robots.txt`: `Disallow: /api/` | Descartada | `landing.jobs/robots.txt` |
| **Jobfluent** | Sin feed | `robots.txt` prohíbe `/api/*` y bloquea ClaudeBot y GPTBot | Descartada | — |
| **Joppy** | MCP oficial para candidatos, con tu cuenta | No es un feed de ofertas; es tu cuenta | Descartada por ahora | [joppy.me/ai](https://www.joppy.me/ai/candidates) |
| **Arc.dev** | Sin API | Las condiciones (§7.7) prohíben scripts y la monitorización | Descartada | [condiciones](https://arc.dev/terms) |
| **Hacker News «Who is hiring»** | API de Algolia oficial | Permitida, pero son comentarios en texto libre de un hilo que cambia cada mes, y no se pueden leer bien como ofertas | Descartada (por formato, no por permiso) | [hn.algolia.com/api](https://hn.algolia.com/api) |
| **Stack Overflow Jobs, GitHub Jobs** | — | Cerrados en 2022 y 2021 | — | — |
| **Getro** (bolsas de ecosistemas) | API solo para el administrador de cada bolsa | — | Descartada | — |
| **Startup Valencia, Lanzadera, Marina de Empresas** | No tienen bolsa pública con feed | — | — | — |

## Remoto

| Fuente | Acceso | Condiciones y robots.txt | En Dossier | Fuentes consultadas |
| --- | --- | --- | --- | --- |
| **Himalayas** | API oficial `himalayas.app/jobs/api/search`, sin clave | La cláusula 30A de las condiciones exime la API pública de la prohibición de scraping. Pide identificar a Himalayas como fuente, enlazar a `applicationLink` y no pasar las ofertas a terceros | **Añadido** `HIMALAYAS` (config del catálogo dossier-portals) | [API](https://himalayas.app/api), [condiciones](https://himalayas.app/terms#api) |
| **Jobicy** | API oficial `jobicy.com/api/v2/remote-jobs`, sin clave | Pide citar Jobicy como fuente con enlace. Límite de 30 peticiones por segundo | **Añadido** `JOBICY` (catálogo); se descarga como mucho una vez por hora | [docs](https://jobicy.com/jobs-rss-feed) |
| **Remote OK** | API pública `remoteok.com/api` | Pide enlazar a la oferta en Remote OK y nombrarlo como fuente. `robots.txt`: `Allow: /` | **Añadido** `REMOTEOK` (catálogo); como mucho una vez por hora | [API](https://remoteok.com/api) |
| **Remotive** | API `remotive.com/api/remote-jobs` y RSS `remotive.com/remote-jobs/feed` | La documentación permite la API (como mucho 4 veces al día), pero su `robots.txt` dice `Disallow: /api/*`. El RSS no está prohibido. Pide enlazar y citar Remotive | **Añadido** `REMOTIVE` por **RSS**, no por la API (config propia del fork, versión 1.1.0, más nueva que la del catálogo); como mucho cada 6 horas | [RSS](https://remotive.com/remote-jobs/rss-feed), [API](https://github.com/remotive-com/remote-jobs-api) |
| **4 Day Week** | API oficial `4dayweek.io/api/v2/jobs`, sin clave | «All we ask is that you link back». `robots.txt` permite `/api/v2`. Límite de 60 peticiones por minuto | **Añadido** `FOURDAYWEEK` | [developers](https://4dayweek.io/developers) |
| **We Work Remotely** | RSS público `weworkremotely.com/remote-jobs.rss` | La página del RSS pide atribuir y enlazar a WWR. Las condiciones de la API, que exige un token, son más estrictas y no se usan | **Añadido** `WEWORKREMOTELY`; como mucho una vez por hora | [RSS](https://weworkremotely.com/remote-job-rss-feed), [API terms](https://weworkremotely.com/api-terms-and-guidelines) |
| **Working Nomads** | API `workingnomads.com/api/exposed_jobs/`, enlazada desde el pie de su web | `robots.txt` lo permite todo. Las condiciones no hablan de la API, pero prohíben el uso comercial y hacer un producto que compita | **Añadido** `WORKINGNOMADS`; como mucho una vez por hora | [condiciones](https://www.workingnomads.com/terms-and-conditions) |
| **Remote First Jobs** | RSS públicos por área: `remotefirstjobs.com/rss/jobs/{área}.rss` | «Our RSS feeds are free and public». Pide citar la fuente. Su API (`/api/`) está prohibida en `robots.txt` y no se usa | **Añadido** `REMOTEFIRSTJOBS`, con un campo para elegir el área | [RSS](https://remotefirstjobs.com/rss) |
| **Jobspresso** | Feed `jobspresso.co/feed/job_feed/` | Las condiciones prohíben el uso comercial y hacer espejos de la web. Se lee el feed sin parámetros, porque `robots.txt` prohíbe `/*?` | **Añadido** `JOBSPRESSO`, para uso personal | [condiciones](https://jobspresso.co/terms-and-conditions/) |
| **NoDesk** | Feed RSS | Las condiciones prohíben «scrape, crawl or spider» | Descartada | [condiciones](https://nodesk.co/legal/terms/) |
| **EU Remote Jobs** | Feed de WordPress | Las condiciones (§10) prohíben robots, scrapers y APIs | Descartada | [ToS](https://euremotejobs.com/tos/) |
| **Europe Remotely** | — | `robots.txt`: `Disallow: /` | Descartada | — |
| **Remote Rocketship** | API de pago | — | Descartada (de pago) | [docs](https://www.remoterocketship.com/api-docs) |
| **Remote.co, JustRemote, Dynamite Jobs** | Sin feed | Dynamite bloquea los bots de alertas en `robots.txt` | Descartadas | — |

## Sectoriales

| Fuente | Acceso | Condiciones y robots.txt | En Dossier | Fuentes consultadas |
| --- | --- | --- | --- | --- |
| **Turijobs** (hostelería y turismo) | Sin API | Prohíbe la reproducción salvo autorización escrita; Akamai | **Alertas** | [condiciones](https://www.turijobs.com/es-es/terminos-de-uso) |
| **Hosco** | Sin API | §3.2 y §4.18 prohíben la minería de datos y crear bases de datos; CAPTCHA | Descartada (usa sus alertas) | — |
| **Hosteleo** | Sin feed | El aviso legal prohíbe la reproducción | Descartada (usa sus alertas) | — |
| **iAgua** (agua) | Sin feed | Vercel Security Checkpoint | Descartada | — |
| **Sanidad** (Conselleria de Sanitat, bolsas) | Sin feed | `san.gva.es/robots.txt` bloquea `/es/web/recursos-humans/` para todos salvo Google, Bing y Apple | Descartada; las convocatorias salen en el BOE | `san.gva.es/robots.txt` |
| **Educaweb, Agroempleo, Medi-jobs, COIIM, Ingenieros.es** | — | Cerradas, en venta, solo para socios o sin licencia | Descartadas | — |
| **EURAXESS** (investigación) | Sin API ni RSS | `robots.txt` prohíbe `/*?`, `*/api/*` | Descartada | — |
| **Idealist** (ONG) | API con clave a petición, de sincronización completa | Es para partners, sin búsqueda, y tiene poca cobertura en España | Descartada | [API](https://api-sandbox.idealist.org/listings-api) |
| **Hacesfalta.org** | Sin feed | — | Descartada | — |

## Sector público

| Fuente | Acceso | Condiciones y robots.txt | En Dossier | Fuentes consultadas |
| --- | --- | --- | --- | --- |
| **BOE, sección II.B (oposiciones y concursos)** | RSS oficial `www.boe.es/rss/boe.php?s=2B` (ISO-8859-1), con el número del día | Se permite reutilizar citando «Fuente de los datos: Agencia Estatal Boletín Oficial del Estado» con un enlace, sin alterar el sentido. `robots.txt` no toca `/rss/` | **Añadido** `BOE`: busca tus palabras en el título y el organismo. Con un lugar, solo da las convocatorias que lo nombran en el título. Los ayuntamientos publican aquí el extracto de sus convocatorias, con la provincia: «… (Valencia/València)». Lee el texto de la convocatoria al abrirla | [RSS](https://www.boe.es/rss/), [aviso legal](https://www.boe.es/informacion/aviso_legal/index.php), [API sumario](https://www.boe.es/datosabiertos/documentos/APIsumarioBOE.pdf) |
| **DOGV** | Sin RSS ni API | `robots.txt` prohíbe `/datos/` (los PDF) | Descartada; usa sus alertas por correo | [alertas](https://dogv.gva.es/es/alertas-del-diari-oficial) |
| **LABORA** | Las ofertas están en Punt LABORA (aplicación con sesión, sin feed). Datos abiertos de la GVA: no hay conjunto de ofertas | `labora.gva.es` bloquea Claude-User y ClaudeBot | **Enlace** a Punt LABORA | [Punt LABORA](https://puntlabora.gva.es/puntlabora/ofertas?lang=es) |
| **SEPE / Empléate** | Sin datos abiertos ni interfaz documentada (lo confirma una solicitud abierta en datos.gob.es) | WAF; `robots.txt` del SEPE prohíbe `/*?` | Descartada | [solicitud](https://datos.gob.es/es/solicitud-de-datos/ofertas-de-empleo-del-portal-unico-de-empleo-empleate-sepe-en-formato-reutilizable) |
| **administracion.gob.es (empleo público)** | Sin feed que funcione | `robots.txt` prohíbe `/buscador` y pide una petición por minuto | **Enlace** | [buscador](https://administracion.gob.es/empleopublico/resultadosEmpleo) |
| **EURES** | Sin API pública (solo de entrada para miembros) | `robots.txt` prohíbe `/search/` | **Enlace** (países de la UE) | [aviso legal](https://eures.europa.eu/eures-legal-notice_en) |
| **Ayuntamiento de València, BOP Valencia, UV, UPV** | Sin feeds de ofertas | — | Descartadas; sus convocatorias salen en el BOE (Administración Local, Universidades) | — |

## Bolsas de empleo de empresas (ATS)

Se leen por empresa: en Ajustes → Job search escribes el nombre de cada empresa en ese sistema, uno por línea, como ya se hacía con Greenhouse, Lever y Ashby.

| Sistema | Acceso | Condiciones y robots.txt | En Dossier | Fuentes consultadas |
| --- | --- | --- | --- | --- |
| **Lever (UE)** | `api.eu.lever.co/v0/postings/{empresa}?mode=json`, la misma API pública de Lever para las empresas alojadas en la UE (webs `jobs.eu.lever.co/{empresa}`) | `robots.txt`: `Allow: /`, `Crawl-delay: 1`; se lee una empresa cada vez | **Añadido** `LEVER_EU` | [docs](https://github.com/lever/postings-api) |
| **Workable** | `apply.workable.com/api/v1/widget/accounts/{empresa}?details=true`, documentado para páginas de empleo | `robots.txt` de apply.workable.com lo permite todo | **Añadido** `WORKABLE` | [ayuda](https://help.workable.com/hc/en-us/articles/115012771647) |
| **Personio** | Feed XML de cada web de empleo: `{empresa}.jobs.personio.de/xml` | Documentado para integrar ofertas en otras webs. `robots.txt`: `Allow: /` | **Añadido** `PERSONIO` (alcanza `*.jobs.personio.de`) | [docs](https://developer.personio.de/docs/integration-of-open-positions) |
| **Teamtailor** | RSS de cada web de empleo: `{empresa}.teamtailor.com/jobs.rss` | «All of the data is publicly available» | **Añadido** `TEAMTAILOR` (alcanza `*.teamtailor.com`) | [guía RSS](https://support.teamtailor.com/en/articles/11171756-rss-feed-how-to-guide) |
| **Gem** | Job Board API: `api.gem.com/job_board/v0/{bolsa}/job_posts/` | Documentada para publicar las ofertas en otra web | **Añadido** `GEM` | [docs](https://help.gem.com/databases/gem-help-center/the-job-board-api) |
| **Pinpoint** | `{empresa}.pinpointhq.com/postings.json` | Documentado para listar ofertas en otras webs | **Añadido** `PINPOINT` (alcanza `*.pinpointhq.com`) | [docs](https://developers.pinpointhq.com/docs/jobs-json-endpoint) |
| **Manatal** | `api.manatal.com/open/v3/career-page/{empresa}/jobs/` | Documentado sin autenticación | **Añadido** `MANATAL` | [docs](https://developers.manatal.com/reference/career-page_jobs_list) |
| **SmartRecruiters** | Posting API documentada como pública | Pero `api.smartrecruiters.com/robots.txt` dice `User-agent: * Disallow: /` (solo permite LinkedInBot) | **Descartada** por `robots.txt` | [Posting API](https://developers.smartrecruiters.com/docs/posting-api) |
| **Recruitee** | `{empresa}.recruitee.com/api/offers/` | A partir del 10 de febrero de 2027 exige un token que crea cada empresa | Descartada: dejará de funcionar en dos meses | [autenticación](https://docs.recruitee.com/reference/authentication-1) |
| **Welcome Kit (WTTJ)** | Endpoint público de widget | Necesita la «Org. Ref.» de cada empresa; fechas en texto localizado | Descartada por ahora | — |
| **BambooHR, Breezy, Rippling, Workday** | Responden sin clave | Sin documentación del fabricante para terceros (Workday usa una API interna) | Descartadas | — |
| **Factorial, Join.com, Jobvite, iCIMS, SuccessFactors, Dover, Homerun, Softgarden, Comeet, Taleo** | Solo con clave o configuración de la empresa | — | Descartadas | — |

## Qué abre Dossier por su cuenta (diciembre de 2026)

Además de buscar, Dossier abre por su cuenta la página de una oferta para leer su texto completo (el agente, el botón Score) y consulta las bolsas de las empresas para saber si una oferta sigue abierta. Para eso hay reglas propias (`src/lib/job-search/never-opened.ts` y `automatic-access.ts`):

- **Sitios que nunca abre**, ni por su cuenta ni con el botón Fetch, ni siguiendo una redirección, ni para leer su `robots.txt`: LinkedIn (en cualquier dominio, también `lnkd.in`), Indeed, InfoJobs (la web; la API oficial del portal `INFOJOBS` sigue igual), Glassdoor, Tecnoempleo, Infoempleo, Talent.com, Welcome to the Jungle y Wellfound, con sus subdominios y dominios de cada país. Tampoco los enlaces `/api/v1/go/` de FreeHire, que su `robots.txt` deja para personas. De esas ofertas se pega el texto.
- **El resto**, solo si su `robots.txt` lo permite. Excepción: las API públicas de Ashby y Gem, que responden 401 o 403 a `robots.txt`; la RFC 9309 trata un 4xx como ausencia de reglas, y son las mismas API que el portal ya lee.
- **FreeHire 1.1.0** (`src/lib/portals/built-in/freehire.json`): pide 50 ofertas por página, usa `url` como enlace (o `apply_url`, que solo abre el usuario) y lee el texto en `/api/v1/jobs/{id}`. Sustituye a la 1.0.2 del catálogo.

### Si una oferta sigue abierta

Cada hora (`src/lib/jobs/posting-check.ts`) se comprueban, de una en una y agrupadas por bolsa, las ofertas guardadas, las de la cola del agente y las de candidaturas en borrador que llevan más de 24 horas sin mirar; como mucho 60 al día. Las cerradas se repasan una vez por semana. Nada se borra ni se descarta: solo se marca «Closed».

- **Greenhouse y Lever:** se pide la oferta. Un 404 solo cuenta como cerrada si la bolsa responde con otras ofertas (en Lever se mira también la otra región).
- **Ashby, Workable, Personio, Teamtailor, Gem, Pinpoint y Manatal:** se lee la bolsa entera sin guardarla en caché. Una oferta que falta queda «unknown» la primera vez y pasa a cerrada si vuelve a faltar al menos 20 horas después, y solo si antes se vio en esa bolsa. En Personio y Teamtailor hace falta además un 404 de la página de la oferta.
- **FreeHire:** si su rastreador la vio en los últimos 3 días, está abierta; `closed_at` no basta si el empleador aún la tiene.
- **En la duda, «unknown»:** 401, 403, 429, errores del servidor, tiempo agotado, Teamtailor o Manatal con 100 ofertas, dominios propios y Personio `.com`. Una cerrada que reaparece en su bolsa vuelve a estar abierta.

## Alertas de empleo por correo

El portal «Job alert emails» (`EMAIL_ALERTS`) lee de tu Gmail los correos de alertas de estos portales: LinkedIn, Indeed, InfoJobs, Tecnoempleo, Infoempleo, Glassdoor, Talent.com, Jooble, Trabajos.com, Turijobs, Ticjob, Manfred, Domestika, Wellfound y Welcome to the Jungle. Cada oferta de cada alerta se convierte en una posición con título, empresa, lugar, enlace y fecha (la del correo).

- **Permisos.** Usa el permiso de lectura que Dossier ya pide para la bandeja (`gmail.readonly`). No pide nada nuevo. Solo busca correos de esos remitentes (`from:(…) newer_than:Nd`) y no guarda los correos, solo las ofertas.
- **Enlaces.** Los enlaces se limpian: se quitan el seguimiento y los tokens de inicio de sesión de un solo uso que lleva LinkedIn (`otpToken`, `midToken`). Nunca se sigue una redirección de seguimiento. Las ofertas patrocinadas de Indeed, que no llevan identificador, se guardan con el enlace del anuncio.
- **Qué alertas cuentan.** Los correos de esos portales que no son alertas, como «Tu solicitud se ha enviado» o «Confirma tu correo», no cuentan.
- **Fuera de alcance.** Las alertas de Glassdoor «matches» y las de Welcome to the Jungle solo traen enlaces opacos que no se pueden distinguir de los menús, así que de ellas no se lee nada.
- **Formato de las alertas.** Los formatos de LinkedIn, Indeed y Glassdoor se comprobaron con correos reales publicados en GitHub. Los de InfoJobs, Tecnoempleo, Infoempleo y los demás se dedujeron de cómo enlazan sus ofertas (`/of-i…`, `/rf-…`…). Si un portal cambia su correo, el título sale del propio enlace.

Para activarlas:

1. Conecta Google en **Ajustes → Google** con la lectura de correo activada.
2. En cada portal, guarda una búsqueda y activa sus alertas por correo, mejor diarias, con esa dirección de Gmail.
3. Activa «Job alert emails» en **Ajustes → Job search**. Cada búsqueda leerá las alertas de los últimos 14 días, o del plazo que pida la búsqueda (hasta 30 días).

También puedes pegar una alerta a mano. En Posiciones, abre «Add the jobs in an alert email» y pega el correo. Si el correo copiado no trae los enlaces, pega su código fuente («Mostrar original» en Gmail).

## Lo que tienes que configurar

- **Jooble.** Pide una clave en [jooble.org/api/about](https://jooble.org/api/about) y pégala en Ajustes → Job search.
- **Careerjet.** Necesitas una cuenta de publisher, una clave y la IP pública fija de tu servidor. Úsalo solo si Careerjet acepta este uso.
- **InfoJobs.** Client ID y secret de [developer.infojobs.net](https://developer.infojobs.net/), como antes.
- **Alertas.** Conecta Gmail y suscríbete a las alertas de cada portal (ver arriba).
- **Bolsas de empresas.** Escribe los nombres de las empresas en Lever (UE), Workable, Personio, Teamtailor, Gem, Pinpoint y Manatal.
- **Remote First Jobs.** Elige el área en Ajustes (por defecto, desarrollo de software).

## Para revisar más adelante

- **Recruitee.** Si la empresa publica su token, se podría añadir.
- **Domestika.** Si da permiso por escrito, se podría leer su feed Atom.
- **Careerjet.** Su API está pensada para webs; si no aceptan el uso privado, desactívalo.
- **Enlaces sin comprobar.** El formato de los enlaces de Tecnoempleo (`?te=`), Glassdoor, Jooble y EURES no se comprobó con una petición: Tecnoempleo y Glassdoor bloquean a los agentes, y su `robots.txt` lo pide.

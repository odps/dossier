# Dossier en el homeserver del Xperia

Copia de [AienTech/dossier](https://github.com/AienTech/dossier) (AGPL-3.0) que corre en el homeserver: un Android con Termux, sin Docker, detrás de la pasarela de [odps/homeserver](https://github.com/odps/homeserver). Los cambios van marcados en el código con «Xperia fork» (o «Xperia»). Los de integración (abajo) no cambian nada si no se activan; las mejoras del producto (más abajo) salieron de la auditoría de diciembre de 2026 y están siempre activas.

## Cambios

| Fichero | Qué hace |
| --- | --- |
| `src/lib/database.ts` | Carga el adaptador de SQLite solo si se usa SQLite: su módulo nativo (better-sqlite3) no existe para Android. Admite `?schema=` y `?pool_max=` en `DATABASE_URL` para usar un esquema propio dentro de un PostgreSQL compartido. |
| `src/lib/pdf/render.ts` | `DOSSIER_CHROMIUM_PATH` y `DOSSIER_CHROMIUM_ARGS`: usa el Chromium del sistema (el de Termux) en lugar del de Playwright. |
| `src/lib/ai/providers/openai-compatible.ts` | `DOSSIER_AI_REASONING_EFFORT` (p. ej. `high` con gpt-5.4 en Azure) para escribir y puntuar, y `DOSSIER_AI_REASONING_EFFORT_READING` (`low` por defecto) para las tareas de lectura. Solo con el proveedor OpenAI. |
| `src/proxy.ts` | Con `DOSSIER_TRUST_PROXY_AUTH=1`, una petición que trae `X-Auth-User` de la pasarela abre sesión sin la contraseña de Dossier. Con `DOSSIER_PROXY_SECRET`, solo si además trae la clave de la pasarela en `X-HS-Proxy-Key` (en Android cualquier app llega a 127.0.0.1). |
| `src/lib/auth/gateway.ts`, `src/app/api/mcp/route.ts` | `/api/mcp` acepta las peticiones que autentica la pasarela (X-Auth-User con la clave en X-HS-Proxy-Key; sin `DOSSIER_PROXY_SECRET` no abre MCP). La pasarela lleva ahí los tokens Bearer. |
| `src/lib/notifications`, `src/app/api/avisos/route.ts` | Canal de avisos «Homeserver» (migración `20261216100000_homeserver_notices`). Sus avisos no se envían: esperan en el registro de entregas a que la pasarela los recoja cada minuto en `GET /api/avisos` y los mande por Telegram, como con las demás apps de la suite. Se entregan una vez y caducan a las 24 h. Solo responde con la clave de la pasarela y su usuario (`X-Forwarded-For` no sirve para distinguir: Next.js lo añade siempre). |
| `next.config.ts` | `Cross-Origin-Opener-Policy: unsafe-none` solo en `/fill`, la ventana del rellenador de formularios, que necesita hablar con la página que la abre. |
| `scripts/termux/start.ts` | El arranque en Termux. Fija `PLAYWRIGHT_BROWSERS_PATH`, porque Playwright no arranca en Android sin ella, y limita las conexiones a 4 (`pool_max`, `DOSSIER_DB_POOL_MAX`). Crea `DOSSIER_SECRET` y `DOSSIER_PASSWORD` (en `DOSSIER_DATA_DIR/credentials.json`, 0600). Aplica las migraciones sin el CLI de Prisma, con el mismo registro `_prisma_migrations`. Después carga los temas y arranca el servidor. |
| `.github/workflows/termux.yml` | Con un tag `xperia-v<versión>.<n>`, publica `dossier-termux.tar.gz`, todo JavaScript y sin módulos nativos. |

## Variables en el homeserver

Las pone el updater del homeserver en el servicio `dossier`:

- `DATABASE_URL`, `DOSSIER_DB_SCHEMA=dossier`
- `PORT=8116`, `HOSTNAME=127.0.0.1`, `DOSSIER_DATA_DIR`
- `DOSSIER_TRUST_PROXY_AUTH=1`
- `DOSSIER_TELEMETRY=off`
- `DOSSIER_JOBS_ARBEITSAGENTUR=off`: se usa sin permiso de la agencia.
- `DOSSIER_CHROMIUM_PATH`, `DOSSIER_CHROMIUM_ARGS=--no-sandbox`
- `DOSSIER_PROXY_SECRET`: la clave de la pasarela, leída al arrancar de `~/srv/env/proxy.key`.
- IA: `DOSSIER_AI_PROVIDER=openai`, `DOSSIER_AI_MODEL=gpt-5.4`, `DOSSIER_AI_REASONING_EFFORT=high`, `DOSSIER_AI_TIMEOUT_SECONDS=300`; `DOSSIER_AI_URL` y `DOSSIER_AI_KEY` se leen al arrancar del fichero del asistente (el mismo Azure que Talia).

## Mejoras del producto

Salen de la auditoría como reclutador (`dossier-auditoria.md` en la carpeta del proyecto, fuera del repo).

- **CV y ATS:** títulos sin espaciado al imprimir, Inter sin ligaduras contextuales («–» y «+» se leen bien), viñetas como carácter, «Puesto, Empresa · fechas» en una línea. Modo «ATS-safe» (`atsSafeLayout`): una columna y contacto arriba en todos los temas; el selector de temas da la nota ATS de cada uno. Exportar a texto (copiar o .txt) y a Word (`src/lib/docx.ts`, sin dependencias nuevas) en `GET /api/document-file`. La foto se quita por defecto si la oferta es de EE. UU., Reino Unido, Irlanda, Canadá, Australia o Nueva Zelanda. Metadatos del PDF (`src/lib/pdf/info.ts`) y nombre por defecto `Nombre_Apellido_Puesto_CV.pdf` en ASCII.
- **IA:** el CV adaptado usa los términos exactos de la oferta cuando el perfil los respalda, adapta el titular, pone el resultado medible primero, acorta los puestos de hace más de 10 años y evita clichés. El control de datos inventados (`fact-guard.ts`) usa el perfil como única verdad: lo que pide la oferta sin respaldo se quita del CV y se marca en el resto. `src/lib/ai/untrusted.ts` neutraliza las etiquetas del texto de las ofertas y detecta instrucciones ocultas para IA, que se avisan como señal. Español: saludos y despedidas, tú o usted según la oferta. Puntuación con cobertura parcial, tope por salario y permiso de trabajo (`score-posting@4`). STAR por requisito en la preparación de entrevistas. 12.000 tokens en las tareas largas.
- **Búsqueda y agente:** el agente descarta ofertas de otro sitio, en remoto para otro país o a dos niveles o más del perfil (`src/lib/agent/fit-filter.ts`), con el motivo en «Skipped»; búsquedas nuevas de los últimos 3 días, ordenadas por fecha y con más páginas. Portales InfoJobs (API oficial, con Client ID y secret propios), Greenhouse, Lever y Ashby. Adzuna en España con «remoto/teletrabajo»; formas legales (S.L., S.A., GmbH…) en duplicados; niveles en español. Enlace a la búsqueda de Google en las webs de empleo de las empresas y botón «Apply on the company's site». 21 portales más para España y remoto (Jooble, Careerjet/Opcionempleo, Ticjob, BOE oposiciones, Himalayas, Jobicy, Remote OK, Remotive, We Work Remotely, Workable, Personio, Teamtailor…). Los que prohíben el acceso automático (Tecnoempleo, LinkedIn, Indeed, Infoempleo, Glassdoor…) entran por sus alertas de correo en Gmail («Job alert emails», `src/lib/job-alerts`) y por enlaces a la misma búsqueda en su web. Investigación y veredicto de cada portal en `docs/portales-es.md`.
- **Seguimiento y perfil:** migración `20261210100000_tracking`. Contactos (`/contacts`), quién te recomienda, canal de cada candidatura y mensajes a referidos y responsables. Agradecimiento tras cada entrevista (aviso a las 24 h). Seguimiento en secuencia (7, 14 y 21 días) y estado «No response». Motivo de rechazo. Ofertas con cifras y comparador (`/offers`). Desglose del embudo por canal, portal, agente y perfil, con la mediana de días hasta la primera respuesta. Perfil con GitHub, portfolio, puestos objetivo, salario esperado, preaviso, disponibilidad, permiso de trabajo, carné y nivel o años por habilidad (`src/lib/job-preferences.ts`). Exportación versión 17.
- **Suite MCP:** 37 herramientas `dossier_*` para la cuenta, los ajustes y los perfiles, para agentes externos y Talia. Ver `docs/mcp.md`.
- **Diseño:** rediseño responsive (barra inferior en el móvil, hojas en vez de diálogos, tipografía editorial, modo oscuro, Ctrl/⌘K). Sistema de diseño en `docs/design-system.md`.
- **Rellenar formularios:** bookmarklet que rellena formularios de candidatura en las webs de las empresas sin enviarlos. Ver `docs/form-filler.md`.

## Traer cambios del original

```bash
git fetch upstream
git merge upstream/main     # o el tag de la versión: git merge v1.16.0
```

Después:

1. Pasar los tests.
2. Publicar un tag nuevo, como `xperia-v1.16.0.1`.
3. Actualizar en el homeserver el tag y el SHA-256 de `deploy/apps.json`.

## Tests propios

- `src/lib/database.test.ts`
- El bloque «behind the homeserver's gateway» de `src/proxy.test.ts`
- Los de cada mejora, junto a su código.

En Windows, los tests de base de datos necesitan migrar a mano (`prisma migrate deploy` contra una base `*_test`) y una configuración de vitest sin el `globalSetup`, que lanza `yarn` y no lo encuentra. Fallan por el entorno, no por el código: `env.test.ts` y `session-audit.test.ts` (rutas con `\`), el JSON Schema de portales (CRLF) y `agent/run` si la zona no es UTC.

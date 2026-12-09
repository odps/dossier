# Dossier en el homeserver del Xperia

Copia de [AienTech/dossier](https://github.com/AienTech/dossier) (AGPL-3.0) que corre en el homeserver: un Android con Termux, sin Docker, detrás de la pasarela de [odps/homeserver](https://github.com/odps/homeserver). Los cambios respecto al original son pocos, van marcados en el código con «Xperia fork» y no cambian nada si no se activan.

## Cambios

| Fichero | Qué hace |
| --- | --- |
| `src/lib/database.ts` | Carga el adaptador de SQLite solo si se usa SQLite: su módulo nativo (better-sqlite3) no existe para Android. Admite `?schema=` y `?pool_max=` en `DATABASE_URL` para usar un esquema propio dentro de un PostgreSQL compartido. |
| `src/lib/pdf/render.ts` | `DOSSIER_CHROMIUM_PATH` y `DOSSIER_CHROMIUM_ARGS`: usa el Chromium del sistema (el de Termux) en lugar del de Playwright. |
| `src/lib/ai/providers/openai-compatible.ts` | `DOSSIER_AI_REASONING_EFFORT` (p. ej. `high` con gpt-5.4 en Azure) para escribir y puntuar, y `DOSSIER_AI_REASONING_EFFORT_READING` (`low` por defecto) para las tareas de lectura. Solo con el proveedor OpenAI. |
| `src/proxy.ts` | Con `DOSSIER_TRUST_PROXY_AUTH=1`, una petición que trae `X-Auth-User` de la pasarela abre sesión sin la contraseña de Dossier. Solo es seguro si Dossier escucha en 127.0.0.1 detrás de esa pasarela. |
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

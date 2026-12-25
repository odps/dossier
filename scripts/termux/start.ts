// (Xperia fork) How Dossier starts on the homeserver (an Android phone with
// Termux), where neither Docker nor Prisma's CLI run: Prisma's schema engine
// has no build for Android. In order, like docker/start.sh:
//
//   1. DOSSIER_SECRET and DOSSIER_PASSWORD, made once and kept in
//      DOSSIER_DATA_DIR (0600). Nobody knows the password: the homeserver's
//      gateway signs people in (DOSSIER_TRUST_PROXY_AUTH, src/proxy.ts).
//   2. The migrations in ./migrations that aren't applied yet, with the same
//      bookkeeping as `prisma migrate deploy` (_prisma_migrations), so either
//      can take over from the other. Each is all or nothing (./migrate.ts).
//   3. The seed (built-in themes), as in the image: ./seed.mjs.
//   4. The standalone server: ./server.js.
//
// Bundled with esbuild into the release (see .github/workflows/termux.yml).
// The database's schema comes from DOSSIER_DB_SCHEMA (the homeserver gives
// each app its own); unset, public.

import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { gatewayProblem } from "../../src/lib/auth/gateway";
import { hashPassword } from "../../src/lib/auth/password-hash";

import { migrate, MigrationError } from "./migrate";

const here = path.dirname(fileURLToPath(import.meta.url));

function fail(message: string): never {
  console.error(`Dossier didn't start: ${message}`);
  process.exit(1);
}

type Credentials = { secret: string; password: string };

/** The secret and password hash, made the first time and kept after. */
async function credentials(dataDir: string): Promise<Credentials> {
  const file = path.join(dataDir, "credentials.json");
  if (existsSync(file)) return JSON.parse(readFileSync(file, "utf8")) as Credentials;
  const made: Credentials = {
    secret: randomBytes(48).toString("base64url"),
    password: await hashPassword(randomBytes(32).toString("base64url")),
  };
  writeFileSync(file, JSON.stringify(made), { mode: 0o600 });
  chmodSync(file, 0o600);
  console.log("Made DOSSIER_SECRET and DOSSIER_PASSWORD in", file);
  return made;
}

/**
 * DATABASE_URL with Prisma's schema parameter, for the app and the seed, and
 * the schema first on the search path: the raw queries (src/lib/agent,
 * login-throttle, status-changes) name tables without it.
 */
function withSchema(url: string, schema: string): string {
  const parsed = new URL(url);
  parsed.searchParams.set("schema", schema);
  parsed.searchParams.set("options", `-c search_path=${schema},public`);
  // The homeserver's PostgreSQL allows few connections, shared by every app.
  parsed.searchParams.set("pool_max", process.env.DOSSIER_DB_POOL_MAX || "4");
  return parsed.toString();
}

async function main() {
  // Before anything is touched: the server itself checks it too (src/lib/env.ts).
  const problem = gatewayProblem(process.env);
  if (problem) fail(problem);

  const dataDir = path.resolve(process.env.DOSSIER_DATA_DIR || path.join(here, "data"));
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const url = process.env.DATABASE_URL;
  if (!url || url.startsWith("file:")) fail("DATABASE_URL must be a PostgreSQL connection string.");
  const schema = process.env.DOSSIER_DB_SCHEMA || "public";

  const { secret, password } = await credentials(dataDir);
  process.env.DOSSIER_SECRET ||= secret;
  process.env.DOSSIER_PASSWORD ||= password;
  // Playwright looks for its browsers' folder when it loads, and on Android
  // ("Unsupported platform: android") it has no default: one is given here.
  // The browser itself is the system's (DOSSIER_CHROMIUM_PATH).
  process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.join(dataDir, "ms-playwright");

  const applied = await migrate(url, schema, path.join(here, "migrations")).catch((error: unknown) => {
    if (error instanceof MigrationError) fail(error.message);
    throw error;
  });
  console.log(applied ? `Applied ${applied} migration(s).` : "The database is up to date.");
  process.env.DATABASE_URL = withSchema(url, schema);

  const seed = spawnSync(process.execPath, [path.join(here, "seed.mjs")], { stdio: "inherit", env: process.env });
  if (seed.status !== 0) fail("loading the built-in themes failed (see the error above).");

  process.chdir(here);
  // On SIGTERM Next.js closes its server and waits for every open connection,
  // and an MCP client's event stream never ends: runit's restart then timed
  // out and the homeserver threw the release away. Leave after 5 s at most.
  for (const signal of ["SIGTERM", "SIGINT"] as const) {
    process.once(signal, () => setTimeout(() => process.exit(0), 5_000).unref());
  }
  await import(pathToFileURL(path.join(here, "server.js")).href);
}

main().catch((error: unknown) => fail(String(error instanceof Error ? (error.stack ?? error.message) : error)));

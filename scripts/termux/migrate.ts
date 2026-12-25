// (Xperia fork) The migrations, as `prisma migrate deploy` applies them, for
// scripts/termux/start.ts: Prisma's schema engine has no build for Android.
// The bookkeeping is the same (_prisma_migrations), so either can take over
// from the other, with one difference: here a migration and its row are one
// transaction. Prisma writes the row first and finishes it afterwards, so a
// migration that failed, or a process that was killed halfway, leaves a row
// that stops every later start, also the version the homeserver goes back to.
// Here the database has either the whole migration with its finished row, or
// nothing of it, and the next start, of any version, goes on from there.

import { createHash, randomUUID } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import pg from "pg";

/** Why the migrations can't go on, in words for the log. */
export class MigrationError extends Error {
  override name = "MigrationError";
}

/** How long a migration waits for a table someone else is using, such as a backup, before it gives up: the next start tries again. */
const LOCK_TIMEOUT = "30s";

const quote = (name: string) => `"${name.replaceAll('"', '""')}"`;

/** `sql` without its comments, quoted text and function bodies: only the statements themselves. */
const bareStatements = (sql: string) => sql.replace(/--[^\n]*|\/\*[\s\S]*?\*\/|(\$\w*\$)[\s\S]*?\1|'(?:[^']|'')*'|"(?:[^"]|"")*"/g, " ");

/**
 * What in a migration can't be part of the one transaction it runs in, or
 * null. A COMMIT of its own would keep half a migration, so it's refused
 * before anything runs; PostgreSQL itself refuses the rest inside a
 * transaction, but its error doesn't say what to do about it.
 */
export function outsideTransaction(sql: string): string | null {
  for (const statement of bareStatements(sql).split(";")) {
    const found = /^\s*(begin|start\s+transaction|commit|end|rollback|abort|prepare\s+transaction|vacuum|reindex\s[\s\S]*\bconcurrently|(?:create|drop)\s+(?:unique\s+)?index\s+concurrently|refresh\s[\s\S]*\bconcurrently|(?:create|drop)\s+(?:database|tablespace)|alter\s+system)\b/i.exec(statement);
    if (found) return found[1].replace(/\s+/g, " ").toUpperCase();
  }
  return null;
}

/** Applies the migrations in `dir` that aren't applied yet, in order; returns how many. */
export async function migrate(url: string, schema: string, dir: string): Promise<number> {
  const client = new pg.Client({ connectionString: url, application_name: "dossier-migrate" });
  // A connection that breaks fails the query under way; without a listener it would end the process before its error is told.
  client.on("error", () => {});
  await client.connect();
  try {
    // The homeserver makes the schema; CREATE SCHEMA IF NOT EXISTS would
    // still need the right to create schemas, which the app's role lacks.
    const { rowCount } = await client.query(`SELECT 1 FROM pg_namespace WHERE nspname = $1`, [schema]);
    if (!rowCount) await client.query(`CREATE SCHEMA ${quote(schema)}`);
    // Extensions (citext) live in public: keep it on the path.
    await client.query(`SET search_path TO ${quote(schema)}, public`);
    await client.query(`CREATE TABLE IF NOT EXISTS "_prisma_migrations" (
      "id" VARCHAR(36) PRIMARY KEY NOT NULL,
      "checksum" VARCHAR(64) NOT NULL,
      "finished_at" TIMESTAMPTZ,
      "migration_name" VARCHAR(255) NOT NULL,
      "logs" TEXT,
      "rolled_back_at" TIMESTAMPTZ,
      "started_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
      "applied_steps_count" INTEGER NOT NULL DEFAULT 0
    )`);
    const { rows } = await client.query<{ migration_name: string; finished_at: Date | null; rolled_back_at: Date | null }>(
      `SELECT migration_name, finished_at, rolled_back_at FROM "_prisma_migrations"`,
    );
    // Left by Prisma's CLI or by a Dossier before xperia-v1.15.3.13: whether its SQL was kept isn't known, so nobody guesses.
    const failed = rows.find((r) => !r.finished_at && !r.rolled_back_at);
    if (failed) throw new MigrationError(`the migration ${failed.migration_name} failed before; fix it by hand (see _prisma_migrations).`);
    const applied = new Set(rows.filter((r) => r.finished_at && !r.rolled_back_at).map((r) => r.migration_name));

    const names = readdirSync(dir, { withFileTypes: true })
      .filter((d) => d.isDirectory() && existsSync(path.join(dir, d.name, "migration.sql")))
      .map((d) => d.name)
      .sort();
    let count = 0;
    for (const name of names) {
      if (applied.has(name)) continue;
      const file = readFileSync(path.join(dir, name, "migration.sql"));
      const sql = file.toString("utf8");
      const refused = outsideTransaction(sql);
      if (refused) throw new MigrationError(`the migration ${name} has ${refused}, which can't be part of a transaction. Nothing of it was applied.`);
      const id = randomUUID();
      try {
        await client.query("BEGIN");
        await client.query(`SET LOCAL lock_timeout = '${LOCK_TIMEOUT}'`);
        await client.query(`INSERT INTO "_prisma_migrations" (id, checksum, migration_name) VALUES ($1, $2, $3)`, [id, createHash("sha256").update(file).digest("hex"), name]);
        await client.query(sql);
        // clock_timestamp(): now() is when the transaction began.
        await client.query(`UPDATE ${quote(schema)}."_prisma_migrations" SET finished_at = clock_timestamp(), applied_steps_count = 1 WHERE id = $1`, [id]);
        await client.query("COMMIT");
      } catch (error) {
        // Without a connection there's nothing to roll back: PostgreSQL has done it.
        await client.query("ROLLBACK").catch(() => {});
        throw new MigrationError(`the migration ${name} failed: ${String(error)}. Nothing of it was kept.`);
      }
      count++;
    }
    return count;
  } finally {
    await client.end().catch(() => {});
  }
}

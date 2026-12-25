import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { testDatabaseUrl, testsUseSqlite } from "@/test/db";

import { migrate, MigrationError, outsideTransaction } from "./migrate";

// (Xperia fork) The homeserver's migrations against the test database, in a
// schema of their own. What matters is what a failure or a power cut leaves
// behind: nothing that stops the next start, of this version or of the one
// the homeserver goes back to.

const SCHEMA = "termux_migrate_test";

describe.skipIf(testsUseSqlite())("migrations on the homeserver", () => {
  let db: pg.Client;
  let dir = "";
  beforeAll(async () => {
    db = new pg.Client({ connectionString: testDatabaseUrl() });
    await db.connect();
  });
  beforeEach(async () => {
    await db.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
    dir = mkdtempSync(path.join(tmpdir(), "dossier-migrations-"));
    return () => rmSync(dir, { recursive: true, force: true });
  });
  afterAll(async () => {
    await db.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
    await db.end();
  });

  const write = (name: string, sql: string) => {
    mkdirSync(path.join(dir, name), { recursive: true });
    writeFileSync(path.join(dir, name, "migration.sql"), sql);
  };
  const run = (from = dir) => migrate(testDatabaseUrl(), SCHEMA, from);
  const rows = async () =>
    (await db.query<{ migration_name: string; done: boolean }>(`SELECT migration_name, finished_at IS NOT NULL AND rolled_back_at IS NULL AS done FROM ${SCHEMA}._prisma_migrations ORDER BY migration_name`)).rows;
  const tables = async () => (await db.query<{ table_name: string }>(`SELECT table_name FROM information_schema.tables WHERE table_schema = $1 AND table_name <> '_prisma_migrations' ORDER BY 1`, [SCHEMA])).rows.map((row) => row.table_name);

  it("applies what's pending, once, with Prisma's bookkeeping", async () => {
    write("1_first", `CREATE TABLE "One" (id int);`);
    expect(await run()).toBe(1);
    write("2_second", `CREATE TABLE "Two" (id int);`);
    expect(await run()).toBe(1);
    expect(await run()).toBe(0);
    expect(await rows()).toEqual([{ migration_name: "1_first", done: true }, { migration_name: "2_second", done: true }]);
    expect((await db.query(`SELECT applied_steps_count, checksum, finished_at >= started_at AS after FROM ${SCHEMA}._prisma_migrations`)).rows[0]).toEqual({ applied_steps_count: 1, checksum: expect.stringMatching(/^[0-9a-f]{64}$/), after: true });
  });

  it("keeps nothing of one that fails, so the version before starts, and so does this one once it's mended", async () => {
    write("1_first", `CREATE TABLE "One" (id int);`);
    await run();
    write("2_broken", `CREATE TABLE "Two" (id int); INSERT INTO "Missing" VALUES (1);`);
    await expect(run()).rejects.toThrow(MigrationError);
    await expect(run()).rejects.toThrow(/2_broken failed: .*"Missing" does not exist/);
    expect(await rows()).toEqual([{ migration_name: "1_first", done: true }]);
    expect(await tables()).toEqual(["One"]);

    rmSync(path.join(dir, "2_broken"), { recursive: true });
    expect(await run()).toBe(0);
    write("2_broken", `CREATE TABLE "Two" (id int);`);
    expect(await run()).toBe(1);
  });

  it("keeps nothing of one that was cut off halfway", async () => {
    write("1_first", `CREATE TABLE "One" (id int);`);
    write("2_cut", `CREATE TABLE "Two" (id int); SELECT pg_sleep(30);`);
    const cut = expect(run()).rejects.toThrow(/2_cut failed/);
    // Once it's in the middle of the second, its connection goes, as when Android kills the process.
    await expect
      .poll(async () => (await db.query(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE application_name = 'dossier-migrate' AND datname = current_database() AND query LIKE '%pg_sleep(30)%' AND state = 'active'`)).rowCount, { timeout: 10_000 })
      .toBe(1);
    await cut;
    expect(await rows()).toEqual([{ migration_name: "1_first", done: true }]);
    expect(await tables()).toEqual(["One"]);
    write("2_cut", `CREATE TABLE "Two" (id int);`);
    expect(await run()).toBe(1);
  });

  it("refuses one that can't be part of a transaction before any of it runs", async () => {
    write("1_index", `CREATE TABLE "One" (id int); CREATE INDEX CONCURRENTLY "One_id" ON "One" (id);`);
    await expect(run()).rejects.toThrow("the migration 1_index has CREATE INDEX CONCURRENTLY, which can't be part of a transaction.");
    expect(await rows()).toEqual([]);
    expect(await tables()).toEqual([]);
  });

  it("still stops at a row an older version left unfinished: whether its SQL was kept isn't known", async () => {
    write("1_first", `CREATE TABLE "One" (id int);`);
    await run();
    await db.query(`UPDATE ${SCHEMA}._prisma_migrations SET finished_at = NULL`);
    await expect(run()).rejects.toThrow("the migration 1_first failed before; fix it by hand (see _prisma_migrations).");
  });

  it("applies every migration Dossier has", async () => {
    expect(await run("prisma/migrations")).toBeGreaterThan(60);
    expect(await run("prisma/migrations")).toBe(0);
    expect((await rows()).every((row) => row.done)).toBe(true);
  });
});

describe("outsideTransaction", () => {
  it("names what can't run inside one, wherever it is, and nothing else", () => {
    expect(outsideTransaction("SELECT 1;\n  commit ;")).toBe("COMMIT");
    expect(outsideTransaction("BEGIN; SELECT 1; END;")).toBe("BEGIN");
    expect(outsideTransaction("-- first\nVACUUM;")).toBe("VACUUM");
    expect(outsideTransaction('CREATE UNIQUE  INDEX\nCONCURRENTLY "a" ON "b" (c);')).toBe("CREATE UNIQUE INDEX CONCURRENTLY");
    // In a function's body, a comment or a text they're something else.
    expect(outsideTransaction("CREATE FUNCTION f() RETURNS trigger AS $$ BEGIN RETURN NEW; END; $$ LANGUAGE plpgsql;")).toBeNull();
    expect(outsideTransaction("DO $x$ BEGIN; COMMIT; END $x$;")).toBeNull();
    expect(outsideTransaction("/* commit; */ INSERT INTO t VALUES ('a; commit; it''s'); -- vacuum;\nALTER TYPE x ADD VALUE 'y';")).toBeNull();
    expect(outsideTransaction('CREATE INDEX "a" ON "b" (c); ALTER TABLE "commit" ADD COLUMN "end" int;')).toBeNull();
  });
});

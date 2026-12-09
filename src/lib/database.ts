import type { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "@/generated/prisma/client";
import { PrismaClient as SqliteClient } from "@/generated/prisma-sqlite/client";

// Dossier keeps its data in PostgreSQL, or in an SQLite file when
// DATABASE_URL is one ("file:/data/dossier.db"), for a single container
// without a database server. The SQLite schema is made from the PostgreSQL
// one (prisma/sqlite), so both clients have the same models, and the code
// uses the PostgreSQL client's types for both.

/** Whether `url` names an SQLite file rather than a PostgreSQL server. */
export function isSqliteUrl(url: string): boolean {
  return url.startsWith("file:");
}

/** Whether this server keeps its data in SQLite: what DATABASE_URL says, as the app, the desktop app and each test run set it. */
export const usesSqlite = (): boolean => isSqliteUrl(process.env.DATABASE_URL ?? "");

/**
 * The connection string without Prisma's `schema` and `pool_max` parameters,
 * and their values. (Xperia fork) With `?schema=dossier` the tables live in
 * their own schema of a shared PostgreSQL database, as the homeserver gives
 * each app; without it, in `public`, as upstream. `pool_max` caps the
 * connections (node-postgres' default is 10), where the server allows few.
 */
export function pgOptions(url: string): { connectionString: string; schema?: string; max?: number } {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { connectionString: url };
  }
  const schema = parsed.searchParams.get("schema") || undefined;
  const max = Number(parsed.searchParams.get("pool_max")) || undefined;
  if (!schema && !max) return { connectionString: url };
  parsed.searchParams.delete("schema");
  parsed.searchParams.delete("pool_max");
  return { connectionString: parsed.toString(), ...(schema ? { schema } : {}), ...(max ? { max } : {}) };
}

/** A client for the database at `url`. */
export function createPrismaClient(url: string): PrismaClient {
  if (!isSqliteUrl(url)) {
    const { connectionString, schema, max } = pgOptions(url);
    return new PrismaClient({ adapter: new PrismaPg({ connectionString, ...(max ? { max } : {}) }, schema ? { schema } : undefined) });
  }
  return new SqliteClient({ adapter: oneAtATime(url) }) as unknown as PrismaClient;
}

type Adapter = Awaited<ReturnType<PrismaBetterSqlite3["connect"]>>;

/**
 * The SQLite adapter, loaded only when SQLite is used. (Xperia fork) Its
 * native module (better-sqlite3) has no build for Android, where Dossier runs
 * on PostgreSQL: imported at the top, it stopped the server from starting.
 */
function oneAtATime(url: string): PrismaBetterSqlite3 {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { PrismaBetterSqlite3: Base } = require("@prisma/adapter-better-sqlite3") as typeof import("@prisma/adapter-better-sqlite3");

  /**
   * better-sqlite3 has a single connection, and Prisma's adapter only makes
   * transactions wait for each other: a query from elsewhere while one is open
   * would run inside it, and be undone with it. Here every query waits until
   * the open transaction has ended.
   */
  class OneAtATime extends Base {
    async connect(): Promise<Adapter> {
      const adapter = await super.connect();
      let last = Promise.resolve();
      /** Waits for the turns before; returns what ends this one. */
      const turn = async () => {
        const before = last;
        let end!: () => void;
        last = new Promise((resolve) => (end = resolve));
        await before;
        return end;
      };
      const alone =
        <A extends unknown[], R>(call: (...args: A) => Promise<R>) =>
        async (...args: A) => {
          const end = await turn();
          try {
            return await call(...args);
          } finally {
            end();
          }
        };

      return Object.assign(Object.create(adapter), {
        queryRaw: alone(adapter.queryRaw.bind(adapter)),
        executeRaw: alone(adapter.executeRaw.bind(adapter)),
        executeScript: alone(adapter.executeScript.bind(adapter)),
        async startTransaction(...args: Parameters<Adapter["startTransaction"]>) {
          const end = await turn();
          try {
            const transaction = await adapter.startTransaction(...args);
            const ending = (call: () => Promise<void>) => async () => {
              try {
                await call();
              } finally {
                end();
              }
            };
            return Object.assign(Object.create(transaction), {
              commit: ending(() => transaction.commit()),
              rollback: ending(() => transaction.rollback()),
            });
          } catch (error) {
            end();
            throw error;
          }
        },
      } satisfies Partial<Adapter>);
    }
  }
  return new OneAtATime({ url });
}

import { describe, expect, it } from "vitest";

import { pgOptions } from "./database";

// (Xperia fork) The schema parameter, for a shared database.
describe("pgOptions", () => {
  it("takes Prisma's schema parameter out of the connection string", () => {
    expect(pgOptions("postgres://u:p@127.0.0.1:5432/home?sslmode=disable&schema=dossier")).toEqual({
      connectionString: "postgres://u:p@127.0.0.1:5432/home?sslmode=disable",
      schema: "dossier",
    });
  });

  it("takes out the pool's size too", () => {
    expect(pgOptions("postgres://u:p@h/db?schema=dossier&pool_max=4&options=-c%20x")).toEqual({
      connectionString: "postgres://u:p@h/db?options=-c+x",
      schema: "dossier",
      max: 4,
    });
  });

  it("leaves a string without it as it is", () => {
    expect(pgOptions("postgresql://postgres:postgres@localhost:5432/dossier")).toEqual({
      connectionString: "postgresql://postgres:postgres@localhost:5432/dossier",
    });
    expect(pgOptions("not a url")).toEqual({ connectionString: "not a url" });
  });
});

import { describe, expect, it } from "vitest";

import type { WarningCode } from "./factors";
import type { ScoringPosting } from "./questions";
import { postingWarnings } from "./warnings";

const now = new Date("2026-12-17T12:00:00Z");
const posting = (over: Partial<ScoringPosting> = {}): ScoringPosting => ({ title: "AI Engineer", company: "Ledgerly", place: "Madrid", remote: null, salary: "", description: "We build calm finance tools.", ...over });
const warnings = (over: Partial<ScoringPosting>, salaryMin: number | null = 35_000, currency = "EUR") => postingWarnings(posting(over), { salaryMin, currency, now });
const quoted = (code: WarningCode, over: Partial<ScoringPosting>) => warnings(over).find((warning) => warning.code === code)?.quote;

describe("what to know about a posting (Xperia fork)", () => {
  it("has nothing to say about a plain one", () => {
    expect(warnings({})).toEqual([]);
  });

  it("agency: another company's job, by its words or by who posts it", () => {
    expect(quoted("agency", { description: "Somos una consultora. Buscamos para nuestro cliente, del sector banca, un perfil de IA." })).toBe("Buscamos para nuestro cliente, del sector banca, un perfil de IA.");
    expect(quoted("agency", { description: "Our client is a leading bank." })).toBe("Our client is a leading bank.");
    expect(quoted("agency", { description: "Importante empresa del sector energético selecciona:" })).toMatch(/^Importante empresa/);
    expect(quoted("agency", { company: "Randstad España" })).toBe("Randstad España");
    expect(warnings({ company: " " })).toEqual([{ code: "agency", text: "The posting doesn't name the employer." }]);
    expect(warnings({ description: "You'll talk to our clients, grow our client base and learn our client's needs. Nuestros clientes confían en nosotros." })).toEqual([]);
    expect(warnings({ company: "Haystack" })).toEqual([]);
  });

  it("contractor: how it would hire, not the product it sells", () => {
    for (const description of ["Colaboración como autónomo, 40 h semanales.", "Alta de autónomos necesaria.", "This is a B2B contract.", "You'll work as an independent contractor."]) expect(quoted("contractor", { description })).toBe(description);
    expect(quoted("contractor", { title: "Data Engineer (Freelance)" })).toBe("Data Engineer (Freelance)");
    expect(warnings({ description: "Capacidad de trabajar de forma autónoma en agentes autónomos. As a B2B Demand Specialist you sell software to freelancers.\nNo es un contrato mercantil." })).toEqual([]);
  });

  it("salary-below: the most it pays, as a year, against the least expected", () => {
    const below = (salary: string) => warnings({ salary }).find((warning) => warning.code === "salary-below");
    expect(below("€24,000 – €30,000 a year")).toEqual({ code: "salary-below", text: "It pays up to €30,000 a year; you expect at least €35,000.", quote: "€24,000 – €30,000 a year" });
    expect(below("24.000 € - 30.000 €")?.text).toContain("up to €30,000");
    expect(below("25-30k €")?.text).toContain("up to €30,000");
    expect(below("2.000 € al mes")?.text).toContain("up to €24,000");
    expect(below("2.000 €/mes, 14 pagas")?.text).toContain("up to €28,000");
    expect(below("15 €/hora")?.text).toContain("up to €26,400");
    expect(below("120 € por día")?.text).toContain("up to €26,400");
    // Reaches it, another currency, net, no top, or no clear period: nothing to say.
    for (const salary of ["€30,000 – €40,000", "$30,000 a year", "1.800 € netos al mes", "desde 30.000 €", "30.000 €+", "2.500 €", "€30,000 a year or €20 an hour", "Competitive", "30.000"]) expect(below(salary)).toBeUndefined();
    expect(warnings({ salary: "€20,000 a year" }, null)).toEqual([]);
    expect(warnings({ salary: "€20,000 a year" }, 35_000, "")).toEqual([]);
  });

  it("salary-below: reads the text when the portal gives no salary", () => {
    expect(quoted("salary-below", { description: "Hemos levantado 20.000 € en premios.\nBanda salarial: 22.000-28.000 € brutos anuales." })).toBe("Banda salarial: 22.000-28.000 € brutos anuales.");
    expect(warnings({ description: "Salario según valía y 50 € al mes en transporte." })).toEqual([]);
  });

  it("mode-mismatch: what the portal says against its text", () => {
    expect(quoted("mode-mismatch", { remote: true, description: "Modelo híbrido en Madrid." })).toBe("Modelo híbrido en Madrid.");
    expect(quoted("mode-mismatch", { remote: true, description: "You'll spend three days a week in the office." })).toBe("You'll spend three days a week in the office.");
    expect(quoted("mode-mismatch", { remote: false, description: "Trabajo 100% remoto." })).toBe("Trabajo 100% remoto.");
    expect(warnings({ remote: true, description: "Remote, or a hybrid role if you prefer. No hay días de oficina." })).toEqual([]);
    expect(warnings({ remote: false, description: "Modelo híbrido, con dos días de teletrabajo." })).toEqual([]);
    expect(warnings({ remote: null, description: "Modelo híbrido." })).toEqual([]);
  });

  it("old: over 60 days", () => {
    expect(warnings({ postedAt: "2026-10-01T00:00:00Z" })).toEqual([{ code: "old", text: "Posted 77 days ago: it may be filled, or always open.", quote: "2026-10-01" }]);
    for (const postedAt of ["2026-11-20T00:00:00Z", null, undefined, "soon"]) expect(warnings({ postedAt })).toEqual([]);
  });

  it("evergreen: a job for later, not the usual line at the end", () => {
    expect(quoted("evergreen", { title: "Candidatura espontánea" })).toBe("Candidatura espontánea");
    expect(quoted("evergreen", { description: "Join our talent pool of engineers." })).toBe("Join our talent pool of engineers.");
    expect(warnings({ description: "Si no encajas, envíanos una candidatura espontánea. If this isn't for you, send an open application. As a recruiter, you'll build a talent pool for future opportunities." })).toEqual([]);
  });

  it("shortens what it quotes", () => {
    expect(quoted("agency", { description: `Our client is a ${"very ".repeat(60)}nice one` })).toHaveLength(160);
  });
});

import { describe, expect, it } from "vitest";

import { ATS_SYSTEMS, atsFormUrl, atsKey, atsRefFromFreehire, atsRefFromUrl, atsRefOf, atsUrl, isFreehireAts, parseAtsRef, type AtsRef } from "./ats";

const UUID = "058166ca-bd65-42d6-9971-8da85de578bc";
const EXAMPLES: AtsRef[] = [
  { system: "GREENHOUSE", board: "acme", id: "6292166004" },
  { system: "LEVER", board: "acme", id: UUID },
  { system: "LEVER_EU", board: "acme", id: UUID },
  { system: "ASHBY", board: "acme.tech", id: UUID },
  { system: "WORKABLE", board: "acme-labs", id: "101EFB7E4A" },
  { system: "PERSONIO", board: "acme-sa", id: "2624638" },
  { system: "TEAMTAILOR", board: "acme", id: "8907147" },
  { system: "GEM", board: "acme", id: "am9icG9zdDoiiTE_lRk13E16vpHmO1j0" },
  { system: "PINPOINT", board: "acme", id: UUID },
  { system: "MANATAL", board: "acme-agency", id: "RYWX4R4R" },
];

describe("the employer's own posting (Xperia fork)", () => {
  it("goes to a key and back, and to its page and back, for every system", () => {
    expect(EXAMPLES.map((ref) => ref.system).toSorted()).toEqual([...ATS_SYSTEMS].toSorted());
    for (const ref of EXAMPLES) {
      expect(parseAtsRef(atsKey(ref)), ref.system).toEqual(ref);
      expect(atsRefFromUrl(atsUrl(ref)), ref.system).toEqual(ref);
      expect(atsFormUrl(ref).startsWith(atsUrl(ref).replace(/\/$/, "")), ref.system).toBe(true);
    }
  });

  it("reads the links each system gives", () => {
    expect(atsRefFromUrl("https://boards.greenhouse.io/acme/jobs/123?gh_src=x")).toEqual({ system: "GREENHOUSE", board: "acme", id: "123" });
    expect(atsRefFromUrl("https://boards.greenhouse.io/embed/job_app?for=acme&token=123")).toEqual({ system: "GREENHOUSE", board: "acme", id: "123" });
    expect(atsRefFromUrl(`https://jobs.lever.co/acme/${UUID}/apply`)).toEqual({ system: "LEVER", board: "acme", id: UUID });
    expect(atsRefFromUrl(`https://jobs.ashbyhq.com/acme/${UUID}/application`)).toEqual({ system: "ASHBY", board: "acme", id: UUID });
    // Teamtailor's id is the number in the link, with the title after it, whatever its feed calls it.
    expect(atsRefFromUrl("https://acme.teamtailor.com/jobs/8845258-sales-representative")).toEqual({ system: "TEAMTAILOR", board: "acme", id: "8845258" });
    expect(atsRefFromUrl("https://acme.teamtailor.com/es-ES/jobs/8845258-x")).toEqual({ system: "TEAMTAILOR", board: "acme", id: "8845258" });
  });

  it("gives nothing for what doesn't say whose posting it is", () => {
    for (const url of [
      "",
      "not a link",
      "ftp://jobs.lever.co/acme/1",
      "https://acme.com/careers?gh_jid=123",
      "https://boards.greenhouse.io/acme",
      "https://job-boards.eu.greenhouse.io/acme/jobs/123",
      "https://apply.workable.com/j/3015007F1C",
      "https://acme.jobs.personio.com/job/1",
      "https://jobs.lever.co/acme/not-an-id",
      "https://jobs.ashbyhq.com/ac%2Fme/058166ca-bd65-42d6-9971-8da85de578bc",
      "https://boards.greenhouse.io/../jobs/123",
      "https://evil.example/boards.greenhouse.io/acme/jobs/123",
      "https://www.pinpointhq.com/en/postings/1",
    ]) {
      expect(atsRefFromUrl(url), url).toBeNull();
    }
  });

  it("reads FreeHire's source and id, splitting at the last colon", () => {
    expect(atsRefFromFreehire("ashby", `acme.tech:${UUID}`)).toEqual({ system: "ASHBY", board: "acme.tech", id: UUID });
    expect(atsRefFromFreehire("teamtailor", "acme.teamtailor.com:8907147")).toEqual({ system: "TEAMTAILOR", board: "acme", id: "8907147" });
    const own = atsRefFromFreehire("teamtailor", "careers.acme.example:8907145")!;
    expect(own).toEqual({ system: "TEAMTAILOR", board: "careers.acme.example", id: "8907145" });
    expect(atsUrl(own)).toBe("https://careers.acme.example/jobs/8907145");
    expect(atsRefFromFreehire("linkedin", "123")).toBeNull();
    expect(atsRefFromFreehire("constructor", "acme:123")).toBeNull();
    expect(atsRefFromFreehire("greenhouse", "123")).toBeNull();
    expect(atsRefFromFreehire("greenhouse", "ac/me:123")).toBeNull();
    expect([isFreehireAts("greenhouse"), isFreehireAts("linkedin")]).toEqual([true, false]);
  });

  it("has no page for a Pinpoint posting known only by its number", () => {
    const ref = atsRefFromFreehire("pinpoint", "acme:642755")!;
    expect([atsUrl(ref), atsFormUrl(ref)]).toEqual(["", ""]);
  });

  it("prefers the stored reference to the link's, and ignores a broken one", () => {
    const posting = { source: "FREEHIRE", externalId: "x", url: "https://boards.greenhouse.io/acme/jobs/123" };
    expect(atsRefOf(posting, "LEVER:other:" + UUID)?.system).toBe("LEVER");
    expect(atsRefOf(posting, "NOPE:other:1")?.system).toBe("GREENHOUSE");
    expect(atsRefOf({ ...posting, url: "" })).toBeNull();
    for (const key of ["", "GREENHOUSE", "GREENHOUSE:acme", "GREENHOUSE:ac/me:1", "GREENHOUSE:acme:1:2", "GREENHOUSE:..:1"]) expect(parseAtsRef(key), key).toBeNull();
  });
});

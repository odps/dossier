import { strFromU8, unzipSync } from "fflate";
import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { GET } from "@/app/api/document-file/route";
import { getSession } from "@/lib/auth/session";
import { createTestClient, resetDatabase, TEST_PROFILE_ID } from "@/test/db";

import { seedBuiltIns } from "../../prisma/seed/built-ins";
import { seedDemo } from "../../prisma/seed/demo";

import { loadDocumentExport } from "./document-export";
import { blocksText } from "./resume-export";

const db = vi.hoisted(() => ({ client: undefined as ReturnType<typeof createTestClient> | undefined }));
vi.mock("@/lib/prisma", async () => {
  const { createTestClient } = await import("@/test/db");
  db.client = createTestClient();
  return { prisma: db.client };
});
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  notFound: () => {
    throw new Error("not found");
  },
}));
vi.mock("@/lib/auth/session", () => ({ getSession: vi.fn() }));
// React's per-request cache would keep the first answer across tests.
vi.mock("react", async (importOriginal) => ({ ...(await importOriginal<typeof import("react")>()), cache: <T,>(fn: T) => fn }));

const prisma = () => db.client!;
const now = new Date(2026, 8, 28, 12);

beforeEach(async () => {
  await resetDatabase(prisma());
  await seedBuiltIns(prisma());
  await seedDemo(prisma(), { now });
  vi.mocked(getSession).mockResolvedValue({ persistent: false, issuedAt: new Date(), expiresAt: new Date() });
});
afterAll(() => prisma().$disconnect());

const ledgerly = () => prisma().application.findFirstOrThrow({ where: { company: "Ledgerly" } });

describe("loadDocumentExport (Xperia fork)", () => {
  it("gives the base resume's blocks, properties and file name", async () => {
    const loaded = await loadDocumentExport("base", { profileId: TEST_PROFILE_ID }, now);
    if ("error" in loaded) throw new Error(loaded.error);
    expect(blocksText(loaded.blocks)).toMatch(/^Jane Doe\nSenior Product Designer\njane\.doe@example\.com \| /);
    expect(loaded.info).toMatchObject({ title: "Jane Doe – Resume", author: "Jane Doe", subject: "Senior Product Designer" });
    expect(loaded.info.keywords?.length).toBeGreaterThan(0);
    expect(loaded.file).toMatchObject({ name: "Jane Doe", role: "Senior Product Designer", doc: "RESUME" });
  });

  it("gives an application's tailored resume and cover letter, with the job as their subject", async () => {
    const { id } = await ledgerly();
    const resume = await loadDocumentExport("resume", { applicationId: id }, now);
    if ("error" in resume) throw new Error(resume.error);
    expect(resume.info.subject).toMatch(/ @ Ledgerly$/);
    expect(resume.blocks.some((block) => block.kind === "bullet")).toBe(true);

    const letter = await loadDocumentExport("letter", { applicationId: id }, now);
    if ("error" in letter) throw new Error(letter.error);
    const text = blocksText(letter.blocks);
    expect(text.startsWith("Jane Doe\n")).toBe(true);
    expect(text.trimEnd().endsWith("Jane Doe")).toBe(true);
    expect(letter.info.title).toBe("Jane Doe – Cover letter");
  });

  it("says what isn't there", async () => {
    expect(await loadDocumentExport("resume", { applicationId: "gone" })).toEqual({ error: "That application no longer exists." });
    expect(await loadDocumentExport("resume", { applicationId: "../base" })).toEqual({ error: "That application no longer exists." });
    const { id } = await ledgerly();
    await prisma().document.deleteMany({ where: { applicationId: id, kind: "COVER_LETTER" } });
    expect(await loadDocumentExport("letter", { applicationId: id })).toEqual({ error: "This application has no cover letter." });
  });
});

describe("GET /api/document-file (Xperia fork)", () => {
  const get = (query: string) => GET(new NextRequest(`http://localhost:3000/api/document-file?${query}`), undefined);

  it("downloads the resume as a Word file and as plain text, named like the PDF", async () => {
    const { id } = await ledgerly();
    const docx = await get(`doc=resume&application=${id}&format=docx`);
    expect(docx.status).toBe(200);
    expect(docx.headers.get("content-type")).toBe("application/vnd.openxmlformats-officedocument.wordprocessingml.document");
    expect(docx.headers.get("content-disposition")).toMatch(/filename\*=UTF-8''Jane_Doe_.+_CV\.docx$/);
    const parts = unzipSync(new Uint8Array(await docx.arrayBuffer()));
    expect(strFromU8(parts["word/document.xml"])).toContain('<w:pStyle w:val="Heading1"/>');

    const txt = await get(`doc=base&format=txt`);
    expect(txt.headers.get("content-type")).toBe("text/plain; charset=utf-8");
    expect(txt.headers.get("content-disposition")).toContain("filename*=UTF-8''Jane_Doe_Senior_Product_Designer_CV.txt");
    expect(await txt.text()).toMatch(/^Jane Doe\n/);
  });

  it("answers 404 for what it doesn't know", async () => {
    expect((await get("doc=base&format=pdf")).status).toBe(404);
    expect((await get("doc=other&format=txt")).status).toBe(404);
    expect((await get("doc=letter&application=gone&format=docx")).status).toBe(404);
  });
});

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestClient, resetDatabase } from "@/test/db";

import { deleteContact, linkContact, markContacted, saveContact, setApplicationSource, setRejectionReason, unlinkContact } from "./actions";

// Xperia fork: contacts and referrals, against the test database, signed in.
const db = vi.hoisted(() => ({ client: undefined as ReturnType<typeof createTestClient> | undefined }));
vi.mock("@/lib/prisma", async () => {
  const { createTestClient } = await import("@/test/db");
  db.client = createTestClient();
  return { prisma: db.client };
});
vi.mock("@/lib/auth/session", () => ({
  getSession: async () => ({ persistent: false, issuedAt: new Date(), expiresAt: new Date(Date.now() + 60_000) }),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const prisma = () => db.client!;
const fields = { name: "Alex Example", title: "Design Lead", company: "Ledgerly", linkedinUrl: "linkedin.com/in/alex-example", email: "", notes: "", relationship: "EMPLOYEE" as const };

beforeEach(async () => {
  await resetDatabase(prisma());
  await prisma().application.create({ data: { id: "app-1", company: "Ledgerly", role: "Designer" } });
});
afterAll(() => prisma().$disconnect());

describe("contacts (Xperia fork)", () => {
  it("adds a contact to an application, with a LinkedIn link made whole, and refuses other sites", async () => {
    const added = await saveContact({ ...fields, applicationId: "app-1", role: "HIRING_MANAGER" });
    if (!added.ok) throw new Error(added.error);
    expect(await prisma().contact.findUniqueOrThrow({ where: { id: added.data.id }, include: { applications: true } })).toMatchObject({
      linkedinUrl: "https://linkedin.com/in/alex-example",
      applications: [{ applicationId: "app-1", role: "HIRING_MANAGER" }],
    });
    expect(await saveContact({ ...fields, linkedinUrl: "https://evil.example/in/alex" })).toMatchObject({ ok: false, fieldErrors: { linkedinUrl: [expect.any(String)] } });
    expect(await saveContact({ ...fields, name: " " })).toMatchObject({ ok: false });

    expect(await saveContact({ ...fields, id: added.data.id, title: "Head of Design" })).toMatchObject({ ok: true });
    expect((await prisma().contact.findUniqueOrThrow({ where: { id: added.data.id } })).title).toBe("Head of Design");
    expect(await markContacted({ id: added.data.id })).toEqual({ ok: true, data: null });
    expect((await prisma().contact.findUniqueOrThrow({ where: { id: added.data.id } })).lastContactedAt).toBeInstanceOf(Date);
  });

  it("names a referrer, which links them and makes it a referral, and forgets them when they leave it", async () => {
    const contact = await prisma().contact.create({ data: { name: "Sam Example" } });
    expect(await setApplicationSource({ applicationId: "app-1", channel: null, referredById: contact.id })).toEqual({ ok: true, data: null });
    expect(await prisma().application.findUniqueOrThrow({ where: { id: "app-1" }, include: { contacts: true } })).toMatchObject({
      channel: "REFERRAL",
      referredById: contact.id,
      contacts: [{ contactId: contact.id, role: "REFERRER" }],
    });
    expect(await linkContact({ applicationId: "app-1", contactId: contact.id, role: "EMPLOYEE" })).toEqual({ ok: true, data: null });
    expect(await unlinkContact({ applicationId: "app-1", contactId: contact.id })).toEqual({ ok: true, data: null });
    expect(await prisma().application.findUniqueOrThrow({ where: { id: "app-1" }, include: { contacts: true } })).toMatchObject({ referredById: null, contacts: [] });
  });

  it("deletes a contact from every application it's in, and keeps the applications", async () => {
    const contact = await prisma().contact.create({ data: { name: "Sam Example", applications: { create: { applicationId: "app-1" } } } });
    await prisma().application.update({ where: { id: "app-1" }, data: { referredById: contact.id } });
    expect(await deleteContact({ id: contact.id })).toMatchObject({ ok: true });
    expect(await prisma().application.findUniqueOrThrow({ where: { id: "app-1" }, include: { contacts: true } })).toMatchObject({ referredById: null, contacts: [] });
    expect(await deleteContact({ id: contact.id })).toMatchObject({ ok: false });
  });

  it("keeps why an application was rejected", async () => {
    expect(await setRejectionReason({ applicationId: "app-1", reason: "SALARY", note: " Above their band. " })).toEqual({ ok: true, data: null });
    expect(await prisma().application.findUniqueOrThrow({ where: { id: "app-1" } })).toMatchObject({ rejectionReason: "SALARY", rejectionNote: "Above their band." });
    expect(await setRejectionReason({ applicationId: "gone", reason: null, note: "" })).toMatchObject({ ok: false });
  });
});

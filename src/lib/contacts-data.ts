import "server-only";

import type { ContactRelationship } from "@/generated/prisma/enums";
import type { ContactView, LinkedContact } from "@/lib/contacts";
import { prisma } from "@/lib/prisma";

// Xperia fork: reading contacts (src/lib/contacts.ts) for the screens.

const CONTACT_FIELDS = { id: true, name: true, title: true, company: true, linkedinUrl: true, email: true, notes: true, relationship: true, lastContactedAt: true } as const;

type ContactRow = { id: string; name: string; title: string; company: string; linkedinUrl: string; email: string; notes: string; relationship: ContactRelationship; lastContactedAt: Date | null; _count: { applications: number } };

const view = ({ _count, lastContactedAt, ...contact }: ContactRow): ContactView => ({ ...contact, lastContactedAt: lastContactedAt?.toISOString() ?? null, applications: _count.applications });

/** Every contact, by name. */
export async function loadContacts(): Promise<ContactView[]> {
  const rows = await prisma.contact.findMany({ select: { ...CONTACT_FIELDS, _count: { select: { applications: true } } }, orderBy: [{ name: "asc" }, { createdAt: "asc" }] });
  return rows.map(view);
}

/** One application's contacts, in the order they were added, with their part in it. */
export async function loadApplicationContacts(applicationId: string): Promise<LinkedContact[]> {
  const links = await prisma.applicationContact.findMany({
    where: { applicationId },
    orderBy: { createdAt: "asc" },
    select: { role: true, contact: { select: { ...CONTACT_FIELDS, _count: { select: { applications: true } } } } },
  });
  return links.map((link) => ({ ...view(link.contact), role: link.role }));
}

/** A contact's applications, newest first, for the Contacts screen. */
export async function loadContactApplications(): Promise<Map<string, { id: string; label: string }[]>> {
  const links = await prisma.applicationContact.findMany({
    orderBy: { createdAt: "desc" },
    select: { contactId: true, application: { select: { id: true, role: true, title: true, company: true } } },
  });
  const byContact = new Map<string, { id: string; label: string }[]>();
  for (const { contactId, application } of links) {
    const label = [application.role.trim() || application.title.trim() || "Untitled application", application.company.trim()].filter(Boolean).join(" at ");
    byContact.set(contactId, [...(byContact.get(contactId) ?? []), { id: application.id, label }]);
  }
  return byContact;
}

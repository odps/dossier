import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
import { loadContactApplications, loadContacts } from "@/lib/contacts-data";

import { ContactsScreen } from "./contacts-screen";

export const metadata: Metadata = { title: "Contacts" };

/**
 * Contacts (Xperia fork): recruiters, hiring managers, people who work where
 * the user applies and those who can refer them, with the applications each
 * is in and when the user last wrote to them.
 */
export default async function ContactsPage() {
  const [contacts, applications] = await Promise.all([loadContacts(), loadContactApplications()]);
  return (
    <>
      <PageHeader
        title="Contacts"
        description="The people behind your applications: recruiters, hiring managers and anyone who can refer you. A referral gets read first, so it's worth asking before you apply."
      />
      <ContactsScreen contacts={contacts.map((contact) => ({ ...contact, appliedTo: applications.get(contact.id) ?? [] }))} />
    </>
  );
}

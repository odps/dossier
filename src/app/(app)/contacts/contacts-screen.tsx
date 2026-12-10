"use client";

import { UsersRound } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { EmptyState } from "@/components/empty-state";
import { toastResult } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { contactLine, relationshipLabel, type ContactView } from "@/lib/contacts";
import { formatShortDay } from "@/lib/dates";

import { deleteContact, markContacted } from "./actions";
import { ContactForm } from "./contact-form";

type ContactRow = ContactView & { appliedTo: { id: string; label: string }[] };

/** The list of contacts, with search, Add, Edit, "I wrote to them" and Delete. */
export function ContactsScreen({ contacts }: { contacts: ContactRow[] }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<ContactRow | null>(null);
  const [pending, startTransition] = useTransition();
  const refresh = () => startTransition(() => router.refresh());

  const words = query.trim().toLowerCase();
  const shown = words ? contacts.filter((contact) => [contact.name, contact.title, contact.company].join(" ").toLowerCase().includes(words)) : contacts;

  return (
    <div className="flex max-w-[860px] flex-col gap-5 px-page pb-20">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <Input aria-label="Search contacts" placeholder="Search by name, title or company" value={query} onChange={(event) => setQuery(event.target.value)} className="min-w-[260px] flex-1" />
        {!adding && <Button onClick={() => setAdding(true)}>Add a contact</Button>}
      </div>
      {adding && (
        <Card>
          <ContactForm
            onDone={() => {
              setAdding(false);
              refresh();
            }}
            onCancel={() => setAdding(false)}
          />
        </Card>
      )}
      {contacts.length === 0 && !adding ? (
        <EmptyState icon={UsersRound} title="No contacts yet.">
          Add the recruiter who wrote to you, the hiring manager, or someone who works where you&apos;re applying. You can also add them from an application&apos;s Contacts tab.
        </EmptyState>
      ) : (
        <ul className="flex flex-col gap-3" aria-label="Contacts">
          {shown.map((contact) => (
            <li key={contact.id}>
              <Card className="flex flex-col gap-3 px-6 py-5">
                {editing === contact.id ? (
                  <ContactForm
                    contact={contact}
                    onDone={() => {
                      setEditing(null);
                      refresh();
                    }}
                    onCancel={() => setEditing(null)}
                  />
                ) : (
                  <>
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                      <h2 className="text-[15px] font-medium">{contact.name}</h2>
                      <span className="text-meta text-muted">
                        {relationshipLabel(contact.relationship)}
                        {contact.lastContactedAt ? ` · last written to ${formatShortDay(new Date(contact.lastContactedAt))}` : " · not written to yet"}
                      </span>
                    </div>
                    {contactLine(contact) && <p className="text-sm">{contactLine(contact)}</p>}
                    <p className="flex flex-wrap gap-x-4 text-meta">
                      {contact.linkedinUrl && (
                        <a href={contact.linkedinUrl} target="_blank" rel="noopener noreferrer" className="text-link underline-offset-2 hover:underline">
                          LinkedIn
                        </a>
                      )}
                      {contact.email && (
                        <a href={`mailto:${contact.email}`} className="text-link underline-offset-2 hover:underline">
                          {contact.email}
                        </a>
                      )}
                    </p>
                    {contact.notes && <p className="text-meta whitespace-pre-wrap text-muted">{contact.notes}</p>}
                    {contact.appliedTo.length > 0 && (
                      <p className="text-meta text-muted">
                        In{" "}
                        {contact.appliedTo.map((application, index) => (
                          <span key={application.id}>
                            {index > 0 && ", "}
                            <Link href={`/applications/${application.id}?tab=contacts`} className="text-link underline-offset-2 hover:underline">
                              {application.label}
                            </Link>
                          </span>
                        ))}
                      </p>
                    )}
                    <div className="flex flex-wrap gap-2 border-t border-line pt-3">
                      <Button variant="secondary" size="sm" onClick={() => setEditing(contact.id)}>
                        Edit
                      </Button>
                      <Button
                        variant="text"
                        size="sm"
                        aria-disabled={pending || undefined}
                        onClick={() => !pending && startTransition(async () => void (toastResult(await markContacted({ id: contact.id })).ok && router.refresh()))}
                      >
                        I wrote to them today
                      </Button>
                      <Button variant="text" size="sm" className="ml-auto" onClick={() => setDeleting(contact)}>
                        Delete
                      </Button>
                    </div>
                  </>
                )}
              </Card>
            </li>
          ))}
        </ul>
      )}
      {words && shown.length === 0 && <p className="text-sm text-muted">No contact matches “{query.trim()}”.</p>}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={`Delete ${deleting?.name ?? "this contact"}?`}
        description="They leave every application they're in, and this can't be undone."
        confirmLabel="Delete contact"
        onConfirm={() => {
          const contact = deleting;
          setDeleting(null);
          if (contact) startTransition(async () => void (toastResult(await deleteContact({ id: contact.id })).ok && router.refresh()));
        }}
      />
    </div>
  );
}

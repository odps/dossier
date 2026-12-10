"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";

import { toastResult } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ApplicationStatus, type ApplicationChannel, type ContactRelationship, type RejectionReason } from "@/generated/prisma/enums";
import { CHANNELS, contactLine, REJECTION_REASONS, RELATIONSHIPS, relationshipLabel, type ContactView, type LinkedContact } from "@/lib/contacts";
import { formatShortDay } from "@/lib/dates";
import type { MessageKind } from "@/lib/message-draft";

import { ContactForm } from "../../contacts/contact-form";
import { linkContact, markContacted, setApplicationSource, setRejectionReason, unlinkContact } from "../../contacts/actions";

/** What the Contacts tab shows (Xperia fork). */
export type TrackingView = {
  /** Where it came from as the user said; null when not said. */
  channel: ApplicationChannel | null;
  /** Where Dossier thinks it came from when the user hasn't said: the job agent, or a portal. */
  guessedChannel: ApplicationChannel | null;
  referredById: string | null;
  rejectionReason: RejectionReason | null;
  rejectionNote: string;
  /** Its contacts, with their part in it. */
  contacts: LinkedContact[];
  /** Every other contact, to add one. */
  others: ContactView[];
};

/**
 * The Contacts tab (Xperia fork): where the application came from and who
 * referred the user, the people involved in it with a drafted message to
 * each (a referral ask, a note to the hiring manager), and, once it's
 * rejected, why. A referral is the channel that gets read first, so the tab
 * says so while there's nobody.
 */
export function ContactsTab({
  applicationId,
  company,
  status,
  tracking,
  aiReady,
  drafting,
  onDraft,
  messageCard,
}: {
  applicationId: string;
  company: string;
  status: ApplicationStatus;
  tracking: TrackingView;
  aiReady: boolean;
  /** A message is being drafted. */
  drafting: boolean;
  onDraft: (kind: Extract<MessageKind, "referral" | "hiring-manager">, contactId: string) => void;
  /** A drafted message to a contact, when there's one. */
  messageCard: ReactNode;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [adding, setAdding] = useState<"new" | "existing" | null>(null);
  const [existing, setExisting] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const run = (work: () => Promise<{ ok: boolean }>) => startTransition(async () => void ((await work()).ok && router.refresh()));

  const linked = new Set(tracking.contacts.map((contact) => contact.id));
  const unlinked = tracking.others.filter((contact) => !linked.has(contact.id));

  return (
    <div className="@container flex flex-1 flex-col items-center gap-4 overflow-auto bg-canvas px-page pt-5 sm:pt-11 pb-16">
      <div className="flex w-full max-w-[720px] flex-wrap justify-between gap-x-3 gap-y-1 text-meta text-muted">
        <span>Contacts and referrals</span>
        <span>Their notes stay private; a message to them uses only name, title and company</span>
      </div>

      <section aria-labelledby="source-heading" className="flex w-full max-w-[720px] flex-col gap-4 rounded-panel border border-line-card bg-card px-5 py-6 sm:px-[30px]">
        <h2 id="source-heading" className="text-[15px] font-medium">
          Where it came from
        </h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Select
            label="Channel"
            value={tracking.channel ?? ""}
            onChange={(event) => run(() => setApplicationSource({ applicationId, channel: (event.target.value || null) as ApplicationChannel | null, referredById: tracking.referredById }).then(toastResult))}
            hint={!tracking.channel && tracking.guessedChannel ? `Counted as ${CHANNELS.find((entry) => entry.value === tracking.guessedChannel)?.label.toLowerCase()} until you say` : undefined}
          >
            <option value="">Not said</option>
            {CHANNELS.map((entry) => (
              <option key={entry.value} value={entry.value}>
                {entry.label}
              </option>
            ))}
          </Select>
          <Select
            label="Referred by"
            value={tracking.referredById ?? ""}
            onChange={(event) => run(() => setApplicationSource({ applicationId, channel: tracking.channel, referredById: event.target.value || null }).then(toastResult))}
          >
            <option value="">Nobody</option>
            {[...tracking.contacts, ...unlinked].map((contact) => (
              <option key={contact.id} value={contact.id}>
                {contact.name}
                {contact.company ? ` (${contact.company})` : ""}
              </option>
            ))}
          </Select>
        </div>
      </section>

      {messageCard}

      <section aria-labelledby="people-heading" className="flex w-full max-w-[720px] flex-col gap-4 rounded-panel border border-line-card bg-card px-5 py-6 sm:px-[30px]">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 id="people-heading" className="text-[15px] font-medium">
            People
          </h2>
          <Link href="/contacts" className="text-meta text-muted underline-offset-2 hover:text-ink hover:underline">
            All contacts
          </Link>
        </div>
        {tracking.contacts.length === 0 && (
          <p className="text-sm text-pretty text-muted">
            Nobody yet. Before you apply, look for someone at {company.trim() || "the company"} on LinkedIn, ideally in the team or whoever posted the job, and ask for a referral: a referred application gets read first.
          </p>
        )}
        <ul className="flex flex-col">
          {tracking.contacts.map((contact) => (
            <li key={contact.id} className="flex flex-col gap-2 border-t border-line py-3.5 first:border-t-0 first:pt-0">
              {editing === contact.id ? (
                <ContactForm
                  contact={contact}
                  applicationId={applicationId}
                  onDone={() => {
                    setEditing(null);
                    router.refresh();
                  }}
                  onCancel={() => setEditing(null)}
                />
              ) : (
                <>
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                    <p className="text-sm">
                      <span className="font-medium">{contact.name}</span>
                      {contactLine(contact) && <span className="text-muted"> · {contactLine(contact)}</span>}
                    </p>
                    <span className="text-meta text-muted">
                      {contact.lastContactedAt ? `Written to ${formatShortDay(new Date(contact.lastContactedAt))}` : "Not written to yet"}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="sr-only" htmlFor={`role-${contact.id}`}>
                      {contact.name}&apos;s part
                    </label>
                    <Select
                      id={`role-${contact.id}`}
                      value={contact.role ?? ""}
                      onChange={(event) => run(() => linkContact({ applicationId, contactId: contact.id, role: (event.target.value || null) as ContactRelationship | null }).then(toastResult))}
                      className="w-auto"
                    >
                      <option value="">{relationshipLabel(contact.relationship)}</option>
                      {RELATIONSHIPS.filter((entry) => entry.value !== contact.relationship).map((entry) => (
                        <option key={entry.value} value={entry.value}>
                          Here: {entry.label.toLowerCase()}
                        </option>
                      ))}
                    </Select>
                    {contact.linkedinUrl && (
                      <a href={contact.linkedinUrl} target="_blank" rel="noopener noreferrer" className="text-meta text-link underline-offset-2 hover:underline">
                        LinkedIn
                      </a>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="secondary" size="sm" aria-disabled={drafting || !aiReady || undefined} onClick={() => !drafting && onDraft("referral", contact.id)}>
                      Ask for a referral
                    </Button>
                    <Button variant="secondary" size="sm" aria-disabled={drafting || !aiReady || undefined} onClick={() => !drafting && onDraft("hiring-manager", contact.id)}>
                      Note to the hiring manager
                    </Button>
                    <Button variant="text" size="sm" aria-disabled={pending || undefined} onClick={() => !pending && run(() => markContacted({ id: contact.id, applicationId }).then(toastResult))}>
                      I wrote to them today
                    </Button>
                    <Button variant="text" size="sm" onClick={() => setEditing(contact.id)}>
                      Edit
                    </Button>
                    <Button variant="text" size="sm" className="ml-auto" aria-disabled={pending || undefined} onClick={() => !pending && run(() => unlinkContact({ applicationId, contactId: contact.id }).then(toastResult))}>
                      Remove from this application
                    </Button>
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
        {adding === "new" ? (
          <div className="border-t border-line pt-4">
            <ContactForm
              applicationId={applicationId}
              defaults={{ company }}
              onDone={() => {
                setAdding(null);
                router.refresh();
              }}
              onCancel={() => setAdding(null)}
            />
          </div>
        ) : adding === "existing" ? (
          <div className="flex flex-wrap items-end gap-2 border-t border-line pt-4">
            <Select label="Contact" value={existing} onChange={(event) => setExisting(event.target.value)} className="min-w-[240px]">
              <option value="" disabled>
                Choose…
              </option>
              {unlinked.map((contact) => (
                <option key={contact.id} value={contact.id}>
                  {contact.name}
                  {contact.company ? ` (${contact.company})` : ""}
                </option>
              ))}
            </Select>
            <Button
              size="sm"
              aria-disabled={!existing || pending || undefined}
              onClick={() =>
                existing &&
                !pending &&
                run(async () => {
                  const result = toastResult(await linkContact({ applicationId, contactId: existing, role: null }));
                  if (result.ok) {
                    setAdding(null);
                    setExisting("");
                  }
                  return result;
                })
              }
            >
              Add
            </Button>
            <Button variant="text" size="sm" onClick={() => setAdding(null)}>
              Cancel
            </Button>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2 border-t border-line pt-4">
            <Button variant="secondary" size="sm" onClick={() => setAdding("new")}>
              Add someone new
            </Button>
            {unlinked.length > 0 && (
              <Button variant="text" size="sm" onClick={() => setAdding("existing")}>
                Add one of your contacts
              </Button>
            )}
          </div>
        )}
      </section>

      {status === ApplicationStatus.REJECTED && (
        <RejectionCard applicationId={applicationId} reason={tracking.rejectionReason} note={tracking.rejectionNote} />
      )}
    </div>
  );
}

/** Why it was rejected, when the user knows: a reason to count, and their own words. */
function RejectionCard({ applicationId, reason: saved, note: savedNote }: { applicationId: string; reason: RejectionReason | null; note: string }) {
  const router = useRouter();
  const [reason, setReason] = useState(saved ?? "");
  const [note, setNote] = useState(savedNote);
  const [pending, startTransition] = useTransition();
  const save = (next: { reason: string; note: string }) =>
    startTransition(async () => {
      const result = toastResult(await setRejectionReason({ applicationId, reason: (next.reason || null) as RejectionReason | null, note: next.note }));
      if (result.ok) router.refresh();
    });
  return (
    <section aria-labelledby="rejection-heading" className="flex w-full max-w-[720px] flex-col gap-4 rounded-panel border border-line-card bg-card px-5 py-6 sm:px-[30px]">
      <h2 id="rejection-heading" className="text-[15px] font-medium">
        Why it was rejected
      </h2>
      <Select
        label="Reason"
        value={reason}
        onChange={(event) => {
          setReason(event.target.value);
          save({ reason: event.target.value, note });
        }}
      >
        <option value="">Not known</option>
        {REJECTION_REASONS.map((entry) => (
          <option key={entry.value} value={entry.value}>
            {entry.label}
          </option>
        ))}
      </Select>
      <Textarea
        label="In their words, or yours"
        rows={2}
        value={note}
        onChange={(event) => setNote(event.target.value)}
        onBlur={() => note !== savedNote && !pending && save({ reason, note })}
      />
    </section>
  );
}

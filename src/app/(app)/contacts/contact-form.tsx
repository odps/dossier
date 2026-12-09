"use client";

import { useState, useTransition } from "react";

import { toastResult } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { ContactRelationship } from "@/generated/prisma/enums";
import { RELATIONSHIPS, type ContactFields } from "@/lib/contacts";

import { saveContact } from "./actions";

const EMPTY: ContactFields = { name: "", title: "", company: "", linkedinUrl: "", email: "", notes: "", relationship: "OTHER" };

/**
 * A contact's details (Xperia fork), to add one or change one. Only what
 * following up needs: their notes stay private and never go to the AI.
 * With an application, a new contact joins it at once.
 */
export function ContactForm({
  contact,
  applicationId,
  defaults,
  onDone,
  onCancel,
}: {
  /** The contact to change; a new one without. */
  contact?: ContactFields & { id: string };
  applicationId?: string;
  /** What a new contact starts with, e.g. the application's company. */
  defaults?: Partial<ContactFields>;
  onDone: (saved: ContactFields & { id: string }) => void;
  onCancel: () => void;
}) {
  const [fields, setFields] = useState<ContactFields>(contact ?? { ...EMPTY, ...defaults });
  const [errors, setErrors] = useState<Partial<Record<string, string[]>>>({});
  const [saving, startSaving] = useTransition();
  const set = <K extends keyof ContactFields>(key: K, value: ContactFields[K]) => setFields((current) => ({ ...current, [key]: value }));

  const save = () =>
    startSaving(async () => {
      const result = await saveContact({ ...fields, ...(contact ? { id: contact.id } : {}), ...(applicationId ? { applicationId } : {}) });
      setErrors(result.ok ? {} : (result.fieldErrors ?? {}));
      toastResult(result);
      if (result.ok) onDone({ ...fields, id: result.data.id });
    });

  return (
    <form
      className="flex flex-col gap-4"
      aria-label={contact ? `Edit ${contact.name}` : "New contact"}
      onSubmit={(event) => {
        event.preventDefault();
        if (!saving) save();
      }}
    >
      <div className="grid grid-cols-1 gap-x-[18px] gap-y-4 sm:grid-cols-2">
        <Input label="Name" value={fields.name} error={errors.name?.[0]} onChange={(event) => set("name", event.target.value)} autoComplete="off" required />
        <Select label="Who they are" value={fields.relationship} onChange={(event) => set("relationship", event.target.value as ContactRelationship)}>
          {RELATIONSHIPS.map((entry) => (
            <option key={entry.value} value={entry.value}>
              {entry.label}
            </option>
          ))}
        </Select>
        <Input label="Job title" placeholder="e.g. Engineering Manager" value={fields.title} onChange={(event) => set("title", event.target.value)} autoComplete="off" />
        <Input label="Company" value={fields.company} onChange={(event) => set("company", event.target.value)} autoComplete="off" />
        <Input label="LinkedIn" placeholder="linkedin.com/in/name" value={fields.linkedinUrl} error={errors.linkedinUrl?.[0]} onChange={(event) => set("linkedinUrl", event.target.value)} autoComplete="off" />
        <Input label="Email (optional)" type="email" value={fields.email} error={errors.email?.[0]} onChange={(event) => set("email", event.target.value)} autoComplete="off" />
      </div>
      <Textarea label="Notes" hint="Private: never sent to the AI." rows={3} value={fields.notes} onChange={(event) => set("notes", event.target.value)} />
      <div className="flex gap-2">
        <Button type="submit" size="sm" aria-disabled={saving || undefined}>
          {saving ? "Saving…" : contact ? "Save" : "Add contact"}
        </Button>
        <Button type="button" variant="text" size="sm" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
